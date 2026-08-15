import { readFile, unlink, writeFile } from "node:fs/promises";
import type { Config } from "../config.js";
import { collectSystem } from "../collectors/system.js";
import { AlertDetector } from "../domain/alerts.js";
import type { SentinelDatabase } from "../infrastructure/database.js";

export class MonitorService {
  private timer: NodeJS.Timeout | null = null;
  private collecting = false;
  private stopped = true;
  private samples = 0;
  private readonly alerts: AlertDetector;
  constructor(
    private readonly config: Config,
    private readonly database: SentinelDatabase,
  ) {
    this.alerts = new AlertDetector(config);
  }
  async start() {
    this.stopped = false;
    await this.detectUncleanShutdown();
    await this.writeMarker();
    await this.tick();
    this.timer = setInterval(
      () => void this.tick(),
      this.config.sampleIntervalMs,
    );
  }
  async stop() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    while (this.collecting)
      await new Promise((resolve) => setTimeout(resolve, 25));
    await unlink(this.config.markerPath).catch(() => undefined);
  }
  private async tick() {
    if (this.stopped || this.collecting) return;
    this.collecting = true;
    try {
      const sample = await collectSystem(this.config);
      this.database.addSample(sample);
      for (const event of this.alerts.evaluate(sample))
        this.database.addEvent(event);
      await this.writeMarker(sample.recordedAt);
      this.samples++;
      if (
        this.samples %
          Math.max(1, Math.round(3600000 / this.config.sampleIntervalMs)) ===
        0
      )
        this.database.cleanup(
          this.config.metricRetentionHours,
          this.config.eventRetentionDays,
        );
    } catch (error) {
      this.database.addEvent({
        severity: "critical",
        source: "collector",
        code: "collection_failed",
        message: "Falló la captura de telemetría",
        details: {
          error: error instanceof Error ? error.message : String(error),
        },
      });
    } finally {
      this.collecting = false;
    }
  }
  private async detectUncleanShutdown() {
    try {
      const previous = JSON.parse(
        await readFile(this.config.markerPath, "utf8"),
      ) as { lastSeen?: string };
      const eventId = this.database.addEvent({
        severity: "critical",
        source: "sentinel",
        code: "unclean_shutdown",
        message: "El monitor anterior no se cerró correctamente",
        details: previous,
      });
      this.database.addIncident(
        {
          title: "Apagado o reinicio inesperado detectado",
          severity: "critical",
          status: "open",
          startedAt: previous.lastSeen,
          reason: "Pendiente de diagnóstico",
          resolution: "",
          notes:
            "Generado automáticamente por una marca de ejecución pendiente.",
        },
        this.database.latestSample(),
        eventId,
      );
    } catch {
      /* No había marca válida. */
    }
  }
  private writeMarker(lastSeen = new Date().toISOString()) {
    return writeFile(
      this.config.markerPath,
      JSON.stringify({ pid: process.pid, lastSeen }),
      "utf8",
    );
  }
}
