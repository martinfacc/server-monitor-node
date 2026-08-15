import type { Config } from "../config.js";
import type { EventInput, SystemSample } from "./types.js";
export class AlertDetector {
  private active = new Map<string, "warning" | "critical">();
  constructor(private readonly config: Config) {}
  evaluate(sample: SystemSample): EventInput[] {
    const findings: Array<
      Omit<EventInput, "severity"> & { severity: "warning" | "critical" }
    > = [];
    const add = (
      code: string,
      severity: "warning" | "critical",
      message: string,
      details: unknown,
    ) =>
      findings.push({ code, severity, source: "threshold", message, details });
    const cpu = sample.cpu.temperatureC;
    if (cpu !== null && cpu >= this.config.tempWarningC)
      add(
        "cpu_temperature",
        cpu >= this.config.tempCriticalC ? "critical" : "warning",
        `CPU a ${cpu.toFixed(1)} °C`,
        { temperatureC: cpu },
      );
    for (const gpu of sample.gpus) {
      if (
        gpu.temperatureC !== null &&
        gpu.temperatureC >= this.config.tempWarningC
      )
        add(
          `gpu_${gpu.index}_temperature`,
          gpu.temperatureC >= this.config.tempCriticalC
            ? "critical"
            : "warning",
          `GPU ${gpu.index} a ${gpu.temperatureC} °C`,
          gpu,
        );
      if (gpu.memoryUsedMiB !== null && gpu.memoryTotalMiB) {
        const percent = (gpu.memoryUsedMiB / gpu.memoryTotalMiB) * 100;
        if (percent >= this.config.gpuMemoryWarningPercent)
          add(
            `gpu_${gpu.index}_memory`,
            "warning",
            `GPU ${gpu.index} VRAM al ${percent.toFixed(1)}%`,
            gpu,
          );
      }
    }
    for (const disk of sample.disks)
      if (disk.percent >= this.config.diskWarningPercent)
        add(
          `disk_${disk.mount}`,
          "warning",
          `Disco ${disk.mount} al ${disk.percent.toFixed(1)}%`,
          disk,
        );
    const current = new Map(findings.map((x) => [x.code, x.severity]));
    const fresh = findings.filter(
      (x) =>
        !this.active.has(x.code) ||
        (this.active.get(x.code) === "warning" && x.severity === "critical"),
    );
    this.active = current;
    return fresh;
  }
}
