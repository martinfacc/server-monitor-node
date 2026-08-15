import { afterEach, describe, expect, it, vi } from "vitest";
import {
  collectLlama,
  normalizeSlots,
  parsePrometheus,
} from "../src/collectors/llama.js";

afterEach(() => vi.unstubAllGlobals());
describe("llama.cpp telemetry", () => {
  it("parses current Prometheus names", () => {
    const value = parsePrometheus(
      `# TYPE llamacpp:tokens_predicted_total counter\nllamacpp:tokens_predicted_total 1200\nllamacpp:predicted_tokens_seconds 33.4\n`,
    );
    expect(value.tokens_predicted_total).toBe(1200);
    expect(value.predicted_tokens_seconds).toBe(33.4);
  });
  it("normalizes slots without inventing context occupancy", () => {
    const [slot] = normalizeSlots([
      {
        id: 0,
        n_ctx: 8192,
        is_processing: true,
        next_token: { n_decoded: 70 },
        params: { temperature: 0.7 },
      },
    ]);
    expect(slot?.contextSize).toBe(8192);
    expect(slot?.contextUsed).toBeNull();
    expect(slot?.decodedTokens).toBe(70);
  });
  it("uses context occupancy when a compatible version exposes it", () => {
    expect(
      normalizeSlots([{ n_ctx: 4096, n_past: 1024 }])[0]?.contextUsed,
    ).toBe(1024);
  });
  it("distingue un servidor alcanzable de uno saludable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/health")
          ? new Response("unavailable", { status: 503 })
          : new Response("not found", { status: 404 }),
      ),
    );
    const telemetry = await collectLlama("http://127.0.0.1:8080");
    expect(telemetry.reachable).toBe(true);
    expect(telemetry.healthy).toBe(false);
    expect(telemetry.healthStatus).toBe(503);
    expect(telemetry.healthLatencyMs).toBeTypeOf("number");
  });
  it("detecta llama.cpp aunque /health no esté habilitado", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/v1/models"))
          return new Response(
            JSON.stringify({ data: [{ id: "modelo.gguf" }] }),
            {
              status: 200,
              headers: { "content-type": "application/json" },
            },
          );
        return new Response("not found", { status: 404 });
      }),
    );
    const telemetry = await collectLlama("http://127.0.0.1:8080");
    expect(telemetry.reachable).toBe(true);
    expect(telemetry.healthy).toBe(true);
    expect(telemetry.modelAlias).toBe("modelo.gguf");
  });
});
