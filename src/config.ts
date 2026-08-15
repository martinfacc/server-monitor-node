import { resolve } from "node:path";
import { z } from "zod";

const schema = z.object({
  SENTINEL_HOST: z.string().default("127.0.0.1"),
  SENTINEL_PORT: z.coerce.number().int().min(1).max(65535).default(8788),
  SENTINEL_DATA_DIR: z.string().default("./data"),
  SENTINEL_SAMPLE_INTERVAL_MS: z.coerce.number().int().min(1000).default(5000),
  SENTINEL_METRIC_RETENTION_HOURS: z.coerce
    .number()
    .int()
    .positive()
    .default(168),
  SENTINEL_EVENT_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
  SENTINEL_LLAMA_BASE_URL: z.string().url().default("http://127.0.0.1:8080"),
  SENTINEL_LLAMA_LOG_PATH: z.string().optional(),
  SENTINEL_LLAMA_PROCESS_NAMES: z.string().default("llama-server,llama-cli"),
  SENTINEL_TEMP_WARNING_C: z.coerce.number().default(82),
  SENTINEL_TEMP_CRITICAL_C: z.coerce.number().default(90),
  SENTINEL_GPU_MEMORY_WARNING_PERCENT: z.coerce.number().default(95),
  SENTINEL_DISK_WARNING_PERCENT: z.coerce.number().default(90),
});

export type Config = ReturnType<typeof loadConfig>;
export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const value = schema.parse(env);
  const dataDir = resolve(value.SENTINEL_DATA_DIR);
  return {
    host: value.SENTINEL_HOST,
    port: value.SENTINEL_PORT,
    dataDir,
    databasePath: resolve(dataDir, "sentinel.db"),
    markerPath: resolve(dataDir, "running.json"),
    sampleIntervalMs: value.SENTINEL_SAMPLE_INTERVAL_MS,
    metricRetentionHours: value.SENTINEL_METRIC_RETENTION_HOURS,
    eventRetentionDays: value.SENTINEL_EVENT_RETENTION_DAYS,
    llamaBaseUrl: value.SENTINEL_LLAMA_BASE_URL.replace(/\/$/, ""),
    llamaLogPath: value.SENTINEL_LLAMA_LOG_PATH
      ? resolve(value.SENTINEL_LLAMA_LOG_PATH)
      : null,
    llamaProcessNames: value.SENTINEL_LLAMA_PROCESS_NAMES.split(",")
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean),
    tempWarningC: value.SENTINEL_TEMP_WARNING_C,
    tempCriticalC: value.SENTINEL_TEMP_CRITICAL_C,
    gpuMemoryWarningPercent: value.SENTINEL_GPU_MEMORY_WARNING_PERCENT,
    diskWarningPercent: value.SENTINEL_DISK_WARNING_PERCENT,
  };
}
