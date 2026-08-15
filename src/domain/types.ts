export type Severity = "info" | "warning" | "critical";
export type IncidentStatus = "open" | "investigating" | "resolved";

export interface GpuSample {
  index: number;
  uuid: string;
  name: string;
  temperatureC: number | null;
  utilizationPercent: number | null;
  memoryUtilizationPercent: number | null;
  memoryUsedMiB: number | null;
  memoryTotalMiB: number | null;
  powerDrawW: number | null;
  powerLimitW: number | null;
  fanPercent: number | null;
  pstate: string;
  graphicsClockMHz: number | null;
  memoryClockMHz: number | null;
  pcieGeneration: number | null;
  pcieWidth: number | null;
}

export interface LlamaSlot {
  id: number | null;
  taskId: number | null;
  processing: boolean;
  contextSize: number | null;
  contextUsed: number | null;
  decodedTokens: number | null;
  promptTokens: number | null;
  promptTokensPerSecond: number | null;
  generatedTokensPerSecond: number | null;
  temperature: number | null;
  topP: number | null;
  topK: number | null;
  maxTokens: number | null;
}

export interface LlamaTelemetry {
  baseUrl: string;
  processRunning: boolean;
  processPids: number[];
  reachable: boolean;
  healthy: boolean;
  healthStatus: number | null;
  healthLatencyMs: number | null;
  metricsAvailable: boolean;
  modelPath: string | null;
  modelAlias: string | null;
  buildInfo: string | null;
  totalSlots: number | null;
  contextSize: number | null;
  promptTokensTotal: number | null;
  generatedTokensTotal: number | null;
  promptTokensPerSecond: number | null;
  generatedTokensPerSecond: number | null;
  requestsProcessing: number | null;
  requestsDeferred: number | null;
  contextHighWatermark: number | null;
  slots: LlamaSlot[];
  defaults: Record<string, number | boolean | string | null>;
}

export interface SystemSample {
  recordedAt: string;
  host: {
    name: string;
    platform: string;
    distro: string;
    release: string;
    uptimeSeconds: number;
  };
  cpu: {
    manufacturer: string;
    brand: string;
    cores: number;
    physicalCores: number;
    percent: number;
    temperatureC: number | null;
    speedGHz: number | null;
  };
  memory: {
    usedBytes: number;
    totalBytes: number;
    availableBytes: number;
    percent: number;
    swapUsedBytes: number;
    swapTotalBytes: number;
    swapPercent: number;
  };
  disks: Array<{
    filesystem: string;
    mount: string;
    type: string;
    usedBytes: number;
    totalBytes: number;
    availableBytes: number;
    percent: number;
  }>;
  diskIo: { readBytesPerSecond: number; writeBytesPerSecond: number };
  network: {
    interface: string;
    receivedBytesPerSecond: number;
    sentBytesPerSecond: number;
    errors: number;
    drops: number;
  }[];
  gpus: GpuSample[];
  processes: Array<{
    pid: number;
    name: string;
    cpuPercent: number;
    memoryPercent: number;
    command: string;
  }>;
  llama: LlamaTelemetry;
}

export interface IncidentInput {
  title: string;
  severity: Severity;
  status: IncidentStatus;
  startedAt?: string | undefined;
  endedAt?: string | null | undefined;
  reason: string;
  resolution: string;
  notes: string;
}

export interface IncidentEvidence {
  capturedAt: string;
  latest: SystemSample | null;
  timeline: SystemSample[];
}

export type IncidentPatch = {
  [K in keyof IncidentInput]?: IncidentInput[K] | undefined;
};

export interface EventInput {
  severity: Severity;
  source: string;
  code: string;
  message: string;
  details?: unknown;
}
