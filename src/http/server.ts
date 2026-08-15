import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { open } from "node:fs/promises";
import { isIP } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Config } from "../config.js";
import type { SentinelDatabase } from "../infrastructure/database.js";
import {
  incidentCreateSchema,
  incidentUpdateSchema,
} from "../domain/schemas.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../public");
const MAX_TAIL_BYTES = 4 * 1024 * 1024;

export function isInternalAddress(address: string | undefined): boolean {
  if (!address) return false;
  const normalized = address.split("%")[0]!.toLowerCase();
  if (normalized === "::1") return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(normalized)?.[1];
  const candidate = mapped ?? normalized;
  if (isIP(candidate) === 4) {
    const octets = candidate.split(".").map(Number);
    const [a, b] = octets;
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && b !== undefined && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    );
  }
  return (
    isIP(candidate) === 6 &&
    (candidate.startsWith("fc") ||
      candidate.startsWith("fd") ||
      /^fe[89ab]/.test(candidate))
  );
}

export async function tail(path: string | null, lines: number) {
  if (!path) return [];
  let handle;
  try {
    handle = await open(path, "r");
    const { size } = await handle.stat();
    let position = size;
    let text = "";
    const blockSize = 64 * 1024;
    while (
      position > 0 &&
      Buffer.byteLength(text) < MAX_TAIL_BYTES &&
      text.split("\n").length <= lines
    ) {
      const length = Math.min(blockSize, position);
      position -= length;
      const buffer = Buffer.allocUnsafe(length);
      const { bytesRead } = await handle.read(buffer, 0, length, position);
      text = buffer.subarray(0, bytesRead).toString("utf8") + text;
    }
    return text.split(/\r?\n/).slice(-lines);
  } catch {
    return [];
  } finally {
    await handle?.close().catch(() => undefined);
  }
}
export function buildServer(config: Config, database: SentinelDatabase) {
  const app = Fastify({ logger: true, bodyLimit: 1024 * 1024 });
  app.addHook("onRequest", async (request, reply) => {
    const address = request.raw.socket.remoteAddress;
    if (!isInternalAddress(address)) {
      request.log.warn({ address }, "Conexión externa rechazada");
      return reply.code(403).send({ error: "internal_network_only" });
    }
  });
  app.register(fastifyStatic, { root, prefix: "/" });
  app.get("/api/health", (_request, reply) => {
    const latestSample = database.latestSample()?.recordedAt ?? null;
    const ageMs = latestSample
      ? Date.now() - Date.parse(latestSample)
      : Infinity;
    const ok = ageMs <= Math.max(15_000, config.sampleIntervalMs * 3);
    return reply.code(ok ? 200 : 503).send({ ok, latestSample });
  });
  app.get("/api/status", () => ({
    sample: database.latestSample(),
    settings: {
      sampleIntervalMs: config.sampleIntervalMs,
      metricRetentionHours: config.metricRetentionHours,
      eventRetentionDays: config.eventRetentionDays,
    },
  }));
  app.get<{ Querystring: { hours?: string } }>("/api/history", (request) => {
    const hours = Math.min(
      168,
      Math.max(0.05, Number(request.query.hours ?? 1) || 1),
    );
    return database.history(
      new Date(Date.now() - hours * 3600000).toISOString(),
    );
  });
  app.get<{ Querystring: { limit?: string } }>("/api/events", (request) =>
    database.events(
      Math.floor(
        Math.min(2000, Math.max(1, Number(request.query.limit ?? 250) || 250)),
      ),
    ),
  );
  app.get<{ Querystring: { limit?: string } }>("/api/incidents", (request) =>
    database.incidents(
      Math.floor(
        Math.min(1000, Math.max(1, Number(request.query.limit ?? 250) || 250)),
      ),
    ),
  );
  app.post("/api/incidents", async (request, reply) => {
    const parsed = incidentCreateSchema.safeParse(request.body);
    if (!parsed.success)
      return reply
        .code(400)
        .send({ error: "invalid_incident", issues: parsed.error.issues });
    const id = database.addIncident(parsed.data, database.captureEvidence());
    return reply.code(201).send({ id });
  });
  app.patch<{ Params: { id: string } }>(
    "/api/incidents/:id",
    async (request, reply) => {
      const parsed = incidentUpdateSchema.safeParse(request.body);
      if (!parsed.success)
        return reply
          .code(400)
          .send({ error: "invalid_incident", issues: parsed.error.issues });
      if (!database.updateIncident(Number(request.params.id), parsed.data))
        return reply.code(404).send({ error: "not_found" });
      return { ok: true };
    },
  );
  app.get<{ Params: { id: string } }>(
    "/api/incidents/:id/evidence",
    async (request, reply) => {
      const evidence = database.incidentEvidence(Number(request.params.id));
      if (!evidence) return reply.code(404).send({ error: "not_found" });
      return evidence;
    },
  );
  app.get<{ Querystring: { lines?: string } }>(
    "/api/llama-log",
    async (request) => {
      const lines = Math.min(
        3000,
        Math.floor(Math.max(10, Number(request.query.lines ?? 300) || 300)),
      );
      return {
        path: config.llamaLogPath,
        lines: await tail(config.llamaLogPath, lines),
      };
    },
  );
  return app;
}
