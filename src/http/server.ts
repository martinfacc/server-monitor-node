import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Config } from "../config.js";
import type { SentinelDatabase } from "../infrastructure/database.js";
import {
  incidentCreateSchema,
  incidentUpdateSchema,
} from "../domain/schemas.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../public");
async function tail(path: string | null, lines: number) {
  if (!path) return [];
  try {
    const text = await readFile(path, "utf8");
    return text.split(/\r?\n/).slice(-lines);
  } catch {
    return [];
  }
}
export function buildServer(config: Config, database: SentinelDatabase) {
  const app = Fastify({ logger: true, bodyLimit: 1024 * 1024 });
  app.register(fastifyStatic, { root, prefix: "/" });
  app.get("/api/health", () => ({
    ok: true,
    latestSample: database.latestSample()?.recordedAt ?? null,
  }));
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
      Math.min(2000, Math.max(1, Number(request.query.limit ?? 250) || 250)),
    ),
  );
  app.get("/api/incidents", () => database.incidents());
  app.post("/api/incidents", async (request, reply) => {
    const parsed = incidentCreateSchema.safeParse(request.body);
    if (!parsed.success)
      return reply
        .code(400)
        .send({ error: "invalid_incident", issues: parsed.error.issues });
    const id = database.addIncident(parsed.data, database.latestSample());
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
  app.get<{ Querystring: { lines?: string } }>(
    "/api/llama-log",
    async (request) => {
      const lines = Math.min(
        3000,
        Math.max(10, Number(request.query.lines ?? 300) || 300),
      );
      return {
        path: config.llamaLogPath,
        lines: await tail(config.llamaLogPath, lines),
      };
    },
  );
  return app;
}
