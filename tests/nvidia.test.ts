import { describe, expect, it } from "vitest";
import { parseNvidiaCsv } from "../src/collectors/nvidia.js";
describe("nvidia-smi", () => {
  it("parses names containing commas", () => {
    const input =
      '0, GPU-1, "RTX 3090, Test", 70, 99, 80, 20000, 24576, 320, 350, 75, P2, 1700, 9500, 3, 1';
    const [gpu] = parseNvidiaCsv(input);
    expect(gpu?.name).toBe("RTX 3090, Test");
    expect(gpu?.pcieWidth).toBe(1);
    expect(gpu?.memoryUsedMiB).toBe(20000);
  });
});
