import type { LlamaSlot, LlamaTelemetry } from "../domain/types.js";

const empty: LlamaTelemetry = {
  baseUrl: "",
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
};
const finite = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

export function parsePrometheus(text: string): Record<string, number> {
  const values: Record<string, number> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^([^\s{]+)(?:\{[^}]*\})?\s+([-+0-9.eE]+)(?:\s+\d+)?$/.exec(
      line,
    );
    if (!match) continue;
    const value = Number(match[2]);
    if (Number.isFinite(value))
      values[match[1]!.replace(/^llamacpp[:_]/, "")] = value;
  }
  return values;
}

export function normalizeSlots(value: unknown): LlamaSlot[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((raw) => record(raw))
    .map((slot) => {
      const params = record(slot.params),
        timings = record(slot.timings),
        next = record(slot.next_token);
      const contextUsed =
        [slot.n_past, slot.n_prompt_tokens, slot.prompt_n, slot.n_tokens]
          .map(finite)
          .find((x) => x !== null) ?? null;
      return {
        id: finite(slot.id),
        taskId: finite(slot.id_task),
        processing: slot.is_processing === true,
        contextSize: finite(slot.n_ctx),
        contextUsed,
        decodedTokens: finite(next.n_decoded ?? slot.n_decoded),
        promptTokens: finite(timings.prompt_n),
        promptTokensPerSecond: finite(timings.prompt_per_second),
        generatedTokensPerSecond: finite(timings.predicted_per_second),
        temperature: finite(params.temperature),
        topP: finite(params.top_p),
        topK: finite(params.top_k),
        maxTokens: finite(params.n_predict ?? params.max_tokens),
      };
    });
}

async function fetchWithTimeout(
  url: string,
  accept: string,
): Promise<{ response: Response | null; latencyMs: number | null }> {
  const started = performance.now();
  try {
    const response = await fetch(url, {
      headers: { accept },
      signal: AbortSignal.timeout(2000),
    });
    return {
      response,
      latencyMs: Math.round((performance.now() - started) * 10) / 10,
    };
  } catch {
    return { response: null, latencyMs: null };
  }
}
async function json(response: Response | null): Promise<unknown> {
  if (!response?.ok) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function collectLlama(baseUrl: string): Promise<LlamaTelemetry> {
  const [healthResult, metricsResult, slotsResult, propsResult, modelsResult] =
    await Promise.all([
      fetchWithTimeout(`${baseUrl}/health`, "application/json"),
      fetchWithTimeout(`${baseUrl}/metrics`, "text/plain"),
      fetchWithTimeout(`${baseUrl}/slots`, "application/json"),
      fetchWithTimeout(`${baseUrl}/props`, "application/json"),
      fetchWithTimeout(`${baseUrl}/v1/models`, "application/json"),
    ]);
  const health = healthResult.response;
  const metricsResponse = metricsResult.response;
  const slotsResponse = slotsResult.response;
  const propsResponse = propsResult.response;
  const modelsResponse = modelsResult.response;
  const metrics = metricsResponse?.ok
    ? parsePrometheus(await metricsResponse.text())
    : {};
  const props = record(await json(propsResponse));
  const models = record(await json(modelsResponse));
  const firstModel = Array.isArray(models.data) ? record(models.data[0]) : {};
  const defaults = record(props.default_generation_settings);
  const params = record(defaults.params);
  const defaultKeys = [
    "n_predict",
    "max_tokens",
    "temperature",
    "top_k",
    "top_p",
    "min_p",
    "repeat_penalty",
  ];
  const defaultValues = Object.fromEntries(
    defaultKeys
      .filter((k) => params[k] !== undefined)
      .map((k) => [k, params[k] as number | boolean | string | null]),
  );
  const telemetryHealthy =
    metricsResponse?.ok === true ||
    slotsResponse?.ok === true ||
    propsResponse?.ok === true ||
    modelsResponse?.ok === true;
  return {
    ...empty,
    baseUrl,
    reachable:
      health !== null ||
      metricsResponse !== null ||
      slotsResponse !== null ||
      propsResponse !== null ||
      modelsResponse !== null,
    healthy:
      health !== null && health.status !== 404 ? health.ok : telemetryHealthy,
    healthStatus: health?.status ?? null,
    healthLatencyMs: healthResult.latencyMs,
    metricsAvailable: Object.keys(metrics).length > 0,
    modelPath: typeof props.model_path === "string" ? props.model_path : null,
    modelAlias:
      typeof props.model_alias === "string"
        ? props.model_alias
        : typeof firstModel.id === "string"
          ? firstModel.id
          : null,
    buildInfo: typeof props.build_info === "string" ? props.build_info : null,
    totalSlots: finite(props.total_slots),
    contextSize: finite(defaults.n_ctx),
    promptTokensTotal: metrics.prompt_tokens_total ?? null,
    generatedTokensTotal: metrics.tokens_predicted_total ?? null,
    promptTokensPerSecond: metrics.prompt_tokens_seconds ?? null,
    generatedTokensPerSecond: metrics.predicted_tokens_seconds ?? null,
    requestsProcessing: metrics.requests_processing ?? null,
    requestsDeferred: metrics.requests_deferred ?? null,
    contextHighWatermark: metrics.n_tokens_max ?? null,
    slots: normalizeSlots(await json(slotsResponse)),
    defaults: defaultValues,
  };
}
