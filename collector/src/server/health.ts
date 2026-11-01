import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Thresholds } from "../config.js";
import { isoUtc } from "../export/payload.js";
import { Store } from "../store/store.js";

export interface HealthOptions {
  dbPath: string;
  publicDir: string;
  collectorRunning: boolean;
  thresholds: Pick<Thresholds, "health_max_probe_age_seconds" | "health_max_export_age_seconds">;
  nowSec?: number;
}

export interface HealthReport {
  status: "ok" | "degraded";
  generated_at: string;
  checks: {
    collector: {
      running: boolean;
      open_sessions: number;
      last_bucket_window: string | null;
      bucket_age_seconds: number | null;
    };
    prober: {
      last_probe_at: string | null;
      age_seconds: number | null;
      max_age_seconds: number;
    };
    export: {
      generated_at: string | null;
      age_seconds: number | null;
      max_age_seconds: number;
    };
    database: { ok: boolean };
  };
  reasons: string[];
}

function ageSeconds(nowSec: number, at: number | null): number | null {
  if (at === null) return null;
  return Math.max(0, nowSec - at);
}

/** Parses the export timestamp; a missing or malformed file means "no export". */
function exportedAt(publicDir: string): number | null {
  try {
    const raw = JSON.parse(readFileSync(join(publicDir, "meta.json"), "utf8")) as { generated_at?: unknown };
    if (typeof raw.generated_at !== "string") return null;
    const parsed = Date.parse(raw.generated_at);
    return Number.isNaN(parsed) ? null : Math.floor(parsed / 1000);
  } catch {
    return null;
  }
}

/**
 * Public health: process liveness, probe freshness and export freshness. It never
 * returns file paths or error details, and it opens SQLite read-only so a health
 * check can never write to the database.
 */
export function buildHealth(options: HealthOptions): { statusCode: 200 | 503; body: HealthReport } {
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const reasons: string[] = [];

  let openSessions = 0;
  let lastProbe: number | null = null;
  let lastBucket: number | null = null;
  let databaseOk = true;
  try {
    const db = new Database(options.dbPath, { readonly: true, fileMustExist: true });
    try {
      const store = new Store(db);
      openSessions = store.openSessionCount();
      lastProbe = store.lastProbeAt();
      lastBucket = store.lastBucketWindow();
    } finally {
      db.close();
    }
  } catch {
    databaseOk = false;
  }

  if (!databaseOk) reasons.push("database_unavailable");
  if (!options.collectorRunning) reasons.push("collector_not_running");

  const probeAge = ageSeconds(nowSec, lastProbe);
  if (probeAge === null || probeAge > options.thresholds.health_max_probe_age_seconds) {
    reasons.push("probe_stale");
  }

  const exportAt = exportedAt(options.publicDir);
  const exportAge = ageSeconds(nowSec, exportAt);
  if (exportAge === null || exportAge > options.thresholds.health_max_export_age_seconds) {
    reasons.push("export_stale");
  }

  const status = reasons.length === 0 ? "ok" : "degraded";
  return {
    statusCode: status === "ok" ? 200 : 503,
    body: {
      status,
      generated_at: isoUtc(nowSec),
      checks: {
        collector: {
          running: options.collectorRunning,
          open_sessions: openSessions,
          last_bucket_window: lastBucket === null ? null : isoUtc(lastBucket),
          bucket_age_seconds: ageSeconds(nowSec, lastBucket),
        },
        prober: {
          last_probe_at: lastProbe === null ? null : isoUtc(lastProbe),
          age_seconds: probeAge,
          max_age_seconds: options.thresholds.health_max_probe_age_seconds,
        },
        export: {
          generated_at: exportAt === null ? null : isoUtc(exportAt),
          age_seconds: exportAge,
          max_age_seconds: options.thresholds.health_max_export_age_seconds,
        },
        database: { ok: databaseOk },
      },
      reasons,
    },
  };
}
