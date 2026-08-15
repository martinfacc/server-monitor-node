import { runCommand } from "../infrastructure/command.js";
import type { GpuSample } from "../domain/types.js";
const fields = [
  "index",
  "uuid",
  "name",
  "temperature.gpu",
  "utilization.gpu",
  "utilization.memory",
  "memory.used",
  "memory.total",
  "power.draw",
  "power.limit",
  "fan.speed",
  "pstate",
  "clocks.current.graphics",
  "clocks.current.memory",
  "pcie.link.gen.current",
  "pcie.link.width.current",
];
const number = (value: string | undefined) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
function parseCsvLine(line: string): string[] {
  let quoted = false,
    current = "",
    parts: string[] = [];
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) {
      parts.push(current.trim());
      current = "";
    } else current += char;
  }
  parts.push(current.trim());
  return parts;
}
export function parseNvidiaCsv(text: string): GpuSample[] {
  return text
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map(parseCsvLine)
    .filter((row) => row.length === fields.length)
    .map((row) => ({
      index: number(row[0]) ?? 0,
      uuid: row[1] ?? "",
      name: row[2] ?? "",
      temperatureC: number(row[3]),
      utilizationPercent: number(row[4]),
      memoryUtilizationPercent: number(row[5]),
      memoryUsedMiB: number(row[6]),
      memoryTotalMiB: number(row[7]),
      powerDrawW: number(row[8]),
      powerLimitW: number(row[9]),
      fanPercent: number(row[10]),
      pstate: row[11] ?? "",
      graphicsClockMHz: number(row[12]),
      memoryClockMHz: number(row[13]),
      pcieGeneration: number(row[14]),
      pcieWidth: number(row[15]),
    }));
}
export async function collectNvidia(): Promise<GpuSample[]> {
  try {
    return parseNvidiaCsv(
      await runCommand("nvidia-smi", [
        `--query-gpu=${fields.join(",")}`,
        "--format=csv,noheader,nounits",
      ]),
    );
  } catch {
    return [];
  }
}
