import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { buildServer, isInternalAddress, tail } from "../src/http/server.js";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((path) => rm(path, { recursive: true })),
  );
});

describe("frontera HTTP", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.20",
    "169.254.2.3",
    "::1",
    "::ffff:192.168.1.2",
    "fd12::1",
    "fe80::1%4",
  ])("permite la dirección interna %s", (address) => {
    expect(isInternalAddress(address)).toBe(true);
  });

  it.each([
    "8.8.8.8",
    "172.15.0.1",
    "172.32.0.1",
    "1.1.1.1",
    "2001:4860::8888",
  ])("rechaza la dirección externa %s", (address) =>
    expect(isInternalAddress(address)).toBe(false),
  );

  it("lee sólo las últimas líneas", async () => {
    const directory = await mkdtemp(join(tmpdir(), "sentinel-tail-"));
    directories.push(directory);
    const path = join(directory, "llama.log");
    await writeFile(path, "uno\ndos\ntres\ncuatro", "utf8");
    expect(await tail(path, 2)).toEqual(["tres", "cuatro"]);
  });

  it("marca la salud como degradada sin una muestra reciente", async () => {
    const database = {
      latestSample: () => null,
      events: () => [],
      incidents: () => [],
    };
    const server = buildServer(loadConfig({}), database as never);
    const response = await server.inject({ method: "GET", url: "/api/health" });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ ok: false, latestSample: null });
    await server.close();
  });

  it("expone la evidencia permanente de un incidente", async () => {
    const evidence = {
      capturedAt: "2026-01-01T00:15:00.000Z",
      latest: null,
      timeline: [],
    };
    const database = {
      latestSample: () => null,
      events: () => [],
      incidents: () => [],
      incidentEvidence: (id: number) => (id === 7 ? evidence : null),
    };
    const server = buildServer(loadConfig({}), database as never);
    const response = await server.inject({
      method: "GET",
      url: "/api/incidents/7/evidence",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(evidence);
    await server.close();
  });
});
