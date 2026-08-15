import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { AlertDetector } from "../src/domain/alerts.js";
import type { SystemSample } from "../src/domain/types.js";

function sample(temperatureC: number): SystemSample {
  return {
    recordedAt: new Date().toISOString(),
    host: {
      name: "test",
      platform: "test",
      distro: "",
      release: "",
      uptimeSeconds: 1,
    },
    cpu: {
      manufacturer: "",
      brand: "",
      cores: 1,
      physicalCores: 1,
      percent: 0,
      temperatureC,
      speedGHz: null,
    },
    memory: {
      usedBytes: 0,
      totalBytes: 1,
      availableBytes: 1,
      percent: 0,
      swapUsedBytes: 0,
      swapTotalBytes: 0,
      swapPercent: 0,
    },
    disks: [],
    diskIo: { readBytesPerSecond: 0, writeBytesPerSecond: 0 },
    network: [],
    gpus: [],
    processes: [],
    llama: {
      baseUrl: "http://127.0.0.1:8080",
      processRunning: false,
      processPids: [],
      reachable: false,
      healthy: false,
      healthStatus: null,
      healthLatencyMs: null,
      metricsAvailable: false,
      modelPath: null,
      modelAlias: null,
      buildInfo: null,
      totalSlots: null,
      contextSize: null,
      promptTokensTotal: null,
      generatedTokensTotal: null,
      promptTokensPerSecond: null,
      generatedTokensPerSecond: null,
      requestsProcessing: null,
      requestsDeferred: null,
      contextHighWatermark: null,
      slots: [],
      defaults: {},
    },
  };
}

describe("AlertDetector", () => {
  it("emite la escalada de warning a critical una sola vez", () => {
    const detector = new AlertDetector(loadConfig({}));
    expect(detector.evaluate(sample(83))[0]?.severity).toBe("warning");
    expect(detector.evaluate(sample(91))[0]?.severity).toBe("critical");
    expect(detector.evaluate(sample(92))).toEqual([]);
  });

  it("vuelve a emitir después de recuperarse", () => {
    const detector = new AlertDetector(loadConfig({}));
    expect(detector.evaluate(sample(83))).toHaveLength(1);
    expect(detector.evaluate(sample(70))).toEqual([]);
    expect(detector.evaluate(sample(83))).toHaveLength(1);
  });
});
