import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";

vi.mock("../src/collectors/system.js", () => ({
  collectSystem: vi.fn(async () => ({ recordedAt: new Date().toISOString() })),
}));

import { MonitorService } from "../src/services/monitor.js";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((path) => rm(path, { recursive: true })),
  );
});

function database() {
  return {
    addSample: vi.fn(),
    addEvent: vi.fn(() => 1),
    addIncident: vi.fn(),
    latestSample: vi.fn(() => null),
    captureEvidence: vi.fn(() => ({
      capturedAt: new Date().toISOString(),
      latest: null,
      timeline: [],
    })),
    cleanup: vi.fn(),
  };
}

async function fixture() {
  const dataDir = await mkdtemp(join(tmpdir(), "sentinel-monitor-"));
  directories.push(dataDir);
  const config = loadConfig({
    SENTINEL_DATA_DIR: dataDir,
    SENTINEL_SAMPLE_INTERVAL_MS: "60000",
  });
  return { config, database: database() };
}

describe("ciclo de vida del monitor", () => {
  it("rechaza una segunda instancia sin borrar la marca ajena", async () => {
    const value = await fixture();
    await writeFile(
      value.config.markerPath,
      JSON.stringify({ pid: process.pid, lastSeen: new Date().toISOString() }),
    );
    const monitor = new MonitorService(value.config, value.database as never);
    await expect(monitor.start()).rejects.toThrow("ya está ejecutándose");
    await monitor.stop();
    expect(await readFile(value.config.markerPath, "utf8")).toContain(
      String(process.pid),
    );
  });

  it("registra una marca obsoleta y elimina sólo la propia al cerrar", async () => {
    const value = await fixture();
    await writeFile(
      value.config.markerPath,
      JSON.stringify({
        pid: 2_147_483_647,
        lastSeen: "2026-01-01T00:00:00.000Z",
      }),
    );
    const monitor = new MonitorService(value.config, value.database as never);
    await monitor.start();
    expect(value.database.addIncident).toHaveBeenCalledOnce();
    expect(value.database.captureEvidence).toHaveBeenCalledWith(
      "2026-01-01T00:00:00.000Z",
      15,
    );
    expect(
      JSON.parse(await readFile(value.config.markerPath, "utf8")).pid,
    ).toBe(process.pid);
    await monitor.stop();
    await expect(readFile(value.config.markerPath)).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});
