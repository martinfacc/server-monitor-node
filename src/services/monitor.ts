import { open, readFile, unlink, type FileHandle } from "node:fs/promises";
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
  private marker: FileHandle | null = null;
  constructor(
    private readonly config: Config,
    private readonly database: SentinelDatabase,
  ) {
    this.alerts = new AlertDetector(config);
  }
  async start() {
    this.stopped = false;
    const previous = await this.acquireMarker();
    if (previous) this.recordUncleanShutdown(previous);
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
    const ownsMarker = this.marker !== null;
    await this.marker?.close().catch(() => undefined);
    this.marker = null;
    if (ownsMarker) await unlink(this.config.markerPath).catch(() => undefined);
  }
  private async tick() {
    if (this.stopped || this.collecting) return;
    this.collecting = true;
    try {
      const sample = await withTimeout(
        collectSystem(this.config),
        Math.max(15_000, this.config.sampleIntervalMs * 2),
      );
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
  private recordUncleanShutdown(previous: { lastSeen?: string }) {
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
        notes: "Generado automáticamente por una marca de ejecución pendiente.",
      },
      this.database.captureEvidence(previous.lastSeen, 15),
      eventId,
    );
  }

  private async acquireMarker(): Promise<{ lastSeen?: string } | null> {
    try {
      this.marker = await open(this.config.markerPath, "wx");
      return null;
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !("code" in error) ||
        error.code !== "EEXIST"
      )
        throw error;
    }
    let previous: { pid?: number; lastSeen?: string } = {};
    try {
      previous = JSON.parse(await readFile(this.config.markerPath, "utf8"));
    } catch {
      // Una marca ilegible también se considera de una ejecución interrumpida.
    }
    if (previous.pid && isProcessAlive(previous.pid))
      throw new Error(`Sentinel ya está ejecutándose con PID ${previous.pid}`);
    await unlink(this.config.markerPath);
    this.marker = await open(this.config.markerPath, "wx");
    return previous;
  }

  private async writeMarker(lastSeen = new Date().toISOString()) {
    if (!this.marker) throw new Error("La marca de ejecución no está abierta");
    const payload = Buffer.from(JSON.stringify({ pid: process.pid, lastSeen }));
    await this.marker.write(payload, 0, payload.length, 0);
    await this.marker.truncate(payload.length);
    await this.marker.sync();
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (
      error instanceof Error &&
      "code" in error &&
      (error as NodeJS.ErrnoException).code === "EPERM"
    );
  }
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`La captura excedió ${timeoutMs} ms`)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
