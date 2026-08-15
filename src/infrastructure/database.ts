import DatabaseConstructor from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type {
  EventInput,
  IncidentEvidence,
  IncidentInput,
  IncidentPatch,
  SystemSample,
} from "../domain/types.js";

const migrations = [
  `CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS samples(id INTEGER PRIMARY KEY AUTOINCREMENT, recorded_at TEXT NOT NULL, payload TEXT NOT NULL);
   CREATE INDEX IF NOT EXISTS idx_samples_recorded_at ON samples(recorded_at);
   CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, recorded_at TEXT NOT NULL, severity TEXT NOT NULL, source TEXT NOT NULL, code TEXT NOT NULL, message TEXT NOT NULL, details TEXT NOT NULL DEFAULT '{}');
   CREATE INDEX IF NOT EXISTS idx_events_recorded_at ON events(recorded_at);
   CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT, title TEXT NOT NULL, severity TEXT NOT NULL, status TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', resolution TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', event_id INTEGER, snapshot TEXT NOT NULL DEFAULT '{}');
   CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON incidents(created_at);`,
];

const parseJson = <T>(value: string): T => JSON.parse(value) as T;

export class SentinelDatabase {
  private readonly db: DatabaseConstructor.Database;
  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseConstructor(path);
    this.db.pragma("journal_mode = WAL");
    // Prioriza la última muestra confirmada frente al rendimiento: debe sobrevivir
    // a una pérdida repentina de energía para funcionar como caja negra.
    this.db.pragma("synchronous = FULL");
    this.db.pragma("busy_timeout = 5000");
    this.db.pragma("foreign_keys = ON");
    this.migrate();
  }
  private migrate() {
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)",
    );
    const applied = new Set(
      (
        this.db.prepare("SELECT version FROM schema_migrations").all() as {
          version: number;
        }[]
      ).map((x) => x.version),
    );
    migrations.forEach((sql, index) => {
      const version = index + 1;
      if (applied.has(version)) return;
      this.db.transaction(() => {
        this.db.exec(sql);
        this.db
          .prepare("INSERT INTO schema_migrations VALUES (?,?)")
          .run(version, new Date().toISOString());
      })();
    });
  }
  addSample(sample: SystemSample) {
    this.db
      .prepare("INSERT INTO samples(recorded_at,payload) VALUES (?,?)")
      .run(sample.recordedAt, JSON.stringify(sample));
  }
  latestSample(): SystemSample | null {
    const row = this.db
      .prepare("SELECT payload FROM samples ORDER BY id DESC LIMIT 1")
      .get() as { payload: string } | undefined;
    return row ? parseJson(row.payload) : null;
  }
  history(since: string, limit = 2000): SystemSample[] {
    return (
      this.db
        .prepare(
          `SELECT payload FROM (
             SELECT id, recorded_at, payload
             FROM samples
             WHERE recorded_at >= ?
             ORDER BY recorded_at DESC, id DESC
             LIMIT ?
           ) ORDER BY recorded_at ASC, id ASC`,
        )
        .all(since, limit) as { payload: string }[]
    ).map((x) => parseJson(x.payload));
  }
  captureEvidence(
    until = new Date().toISOString(),
    minutes = 15,
  ): IncidentEvidence {
    const since = new Date(Date.parse(until) - minutes * 60_000).toISOString();
    const rows = this.db
      .prepare(
        `SELECT payload FROM (
           SELECT id, recorded_at, payload
           FROM samples
           WHERE recorded_at BETWEEN ? AND ?
           ORDER BY recorded_at DESC, id DESC
           LIMIT 1000
         ) ORDER BY recorded_at ASC, id ASC`,
      )
      .all(since, until) as { payload: string }[];
    const timeline = rows.map((row) => parseJson<SystemSample>(row.payload));
    return {
      capturedAt: new Date().toISOString(),
      latest: timeline.at(-1) ?? null,
      timeline,
    };
  }
  addEvent(event: EventInput): number {
    const result = this.db
      .prepare(
        "INSERT INTO events(recorded_at,severity,source,code,message,details) VALUES (?,?,?,?,?,?)",
      )
      .run(
        new Date().toISOString(),
        event.severity,
        event.source,
        event.code,
        event.message,
        JSON.stringify(event.details ?? {}),
      );
    return Number(result.lastInsertRowid);
  }
  events(limit = 250) {
    return (
      this.db
        .prepare("SELECT * FROM events ORDER BY id DESC LIMIT ?")
        .all(limit) as Record<string, unknown>[]
    ).map((x) => ({ ...x, details: parseJson(String(x.details)) }));
  }
  addIncident(
    input: IncidentInput,
    snapshot: IncidentEvidence,
    eventId: number | null = null,
  ): number {
    const now = new Date().toISOString();
    const r = this.db
      .prepare(
        `INSERT INTO incidents(created_at,updated_at,started_at,ended_at,title,severity,status,reason,resolution,notes,event_id,snapshot) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        now,
        now,
        input.startedAt ?? now,
        input.endedAt ?? null,
        input.title,
        input.severity,
        input.status,
        input.reason,
        input.resolution,
        input.notes,
        eventId,
        JSON.stringify(snapshot),
      );
    return Number(r.lastInsertRowid);
  }
  updateIncident(id: number, input: IncidentPatch): boolean {
    const allowed = [
      "title",
      "severity",
      "status",
      "startedAt",
      "endedAt",
      "reason",
      "resolution",
      "notes",
    ] as const;
    const columns: Record<string, string> = {
      startedAt: "started_at",
      endedAt: "ended_at",
    };
    const entries = allowed
      .filter((k) => input[k] !== undefined)
      .map((k) => [columns[k] ?? k, input[k]] as const);
    if (!entries.length) return false;
    entries.push(["updated_at", new Date().toISOString()]);
    const result = this.db
      .prepare(
        `UPDATE incidents SET ${entries.map(([k]) => `${k}=?`).join(",")} WHERE id=?`,
      )
      .run(...entries.map(([, v]) => v), id);
    return result.changes > 0;
  }
  incidents(limit = 250) {
    return this.db
      .prepare(
        `SELECT id, created_at, updated_at, started_at, ended_at, title,
                  severity, status, reason, resolution, notes, event_id,
                  CASE WHEN snapshot != '{}' THEN 1 ELSE 0 END AS has_snapshot
           FROM incidents ORDER BY created_at DESC LIMIT ?`,
      )
      .all(limit) as Record<string, unknown>[];
  }
  incidentEvidence(id: number): IncidentEvidence | null {
    const row = this.db
      .prepare("SELECT snapshot FROM incidents WHERE id=?")
      .get(id) as { snapshot: string } | undefined;
    if (!row) return null;
    const value = parseJson<IncidentEvidence | SystemSample>(row.snapshot);
    if ("timeline" in value) return value;
    if ("recordedAt" in value)
      return { capturedAt: value.recordedAt, latest: value, timeline: [value] };
    return { capturedAt: new Date().toISOString(), latest: null, timeline: [] };
  }
  cleanup(metricHours: number, eventDays: number) {
    const metric = new Date(Date.now() - metricHours * 3600000).toISOString();
    const event = new Date(Date.now() - eventDays * 86400000).toISOString();
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM samples WHERE recorded_at<?").run(metric);
      this.db.prepare("DELETE FROM events WHERE recorded_at<?").run(event);
    })();
  }
  close() {
    this.db.close();
  }
}
