import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

describe("configuración", () => {
  it("escucha la LAN de forma predeterminada", () => {
    expect(loadConfig({}).host).toBe("0.0.0.0");
  });

  it("rechaza porcentajes y temperaturas incoherentes", () => {
    expect(() =>
      loadConfig({ SENTINEL_DISK_WARNING_PERCENT: "101" }),
    ).toThrow();
    expect(() =>
      loadConfig({
        SENTINEL_TEMP_WARNING_C: "90",
        SENTINEL_TEMP_CRITICAL_C: "80",
      }),
    ).toThrow();
  });
});
