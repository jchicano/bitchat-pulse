import { readFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Repository root, resolved from this file's location.
 * Works both from `collector/src` (vitest) and `collector/dist` (compiled CLI),
 * because both directories sit one level below `collector/`.
 */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** All tunables. Values come from JSON config files, never from code. */
export interface Thresholds {
  probe_interval_seconds: number;
  handshake_timeout_ms: number;
  eose_timeout_ms: number;
  degraded_latency_ms: number;
  degraded_flow_ratio_of_baseline: number;
  silent_after_minutes: number;
  bucket_minutes: number;
  geohash_max_precision: number;
  k_min_events: number;
  nip11_timeout_ms: number;
  max_pow_difficulty: number;
  max_concurrent_probes: number;
  probe_jitter_ratio: number;
  recent_probe_window: number;
  recent_disconnect_threshold: number;
  baseline_window_buckets: number;
  baseline_min_buckets: number;
  flow_baseline_min_events: number;
  silent_coverage_min_ratio: number;
  dedupe_cache_size: number;
  reconnect_initial_backoff_ms: number;
  reconnect_max_backoff_ms: number;
  subscribe_since_seconds: number;
  max_concurrent_subscriptions: number;
  collector_flush_interval_ms: number;
  max_future_skew_seconds: number;
  detection_alpha: number;
  detection_z_threshold: number;
  detection_min_absolute_events: number;
  detection_min_observations: number;
  detection_sigma_floor: number;
  detection_health_tolerance_seconds: number;
  detection_lookback_days: number;
  /** Baseline slot granularity: day-of-week + hour (prompt default) or hour only. */
  detection_slot_mode: "dow_hour" | "hour";
  /** Public export (phase 3). */
  export_dir: string;
  export_interval_seconds: number;
  export_status_history_hours: number;
  export_activity_hours: number;
  export_activity_days: number;
  export_anomalies_hours: number;
  export_history_max_segments: number;
  /** Deployment and public server (phase 4). */
  health_max_probe_age_seconds: number;
  health_max_export_age_seconds: number;
  public_cache_seconds: number;
  backup_keep_days: number;
  backup_interval_hours: number;
}

const NUMERIC_KEYS = [
  "probe_interval_seconds",
  "handshake_timeout_ms",
  "eose_timeout_ms",
  "degraded_latency_ms",
  "degraded_flow_ratio_of_baseline",
  "silent_after_minutes",
  "bucket_minutes",
  "geohash_max_precision",
  "k_min_events",
  "nip11_timeout_ms",
  "max_pow_difficulty",
  "max_concurrent_probes",
  "probe_jitter_ratio",
  "recent_probe_window",
  "recent_disconnect_threshold",
  "baseline_window_buckets",
  "baseline_min_buckets",
  "flow_baseline_min_events",
  "silent_coverage_min_ratio",
  "dedupe_cache_size",
  "reconnect_initial_backoff_ms",
  "reconnect_max_backoff_ms",
  "subscribe_since_seconds",
  "max_concurrent_subscriptions",
  "collector_flush_interval_ms",
  "max_future_skew_seconds",
  "detection_alpha",
  "detection_z_threshold",
  "detection_min_absolute_events",
  "detection_min_observations",
  "detection_sigma_floor",
  "detection_health_tolerance_seconds",
  "detection_lookback_days",
  "export_interval_seconds",
  "export_status_history_hours",
  "export_activity_hours",
  "export_activity_days",
  "export_anomalies_hours",
  "export_history_max_segments",
  "health_max_probe_age_seconds",
  "health_max_export_age_seconds",
  "public_cache_seconds",
  "backup_keep_days",
  "backup_interval_hours",
] as const;

export interface AppConfig {
  thresholds: Thresholds;
  userAgent: string;
  dbPath: string;
  configPath: string;
}

export function defaultConfigPath(): string {
  const fromEnv = process.env.PULSE_CONFIG;
  if (fromEnv) return resolve(fromEnv);
  const local = resolve(REPO_ROOT, "config", "thresholds.json");
  if (existsSync(local)) return local;
  return resolve(REPO_ROOT, "config", "thresholds.example.json");
}

export function parseThresholds(raw: Record<string, unknown>, origin = "config"): Thresholds {
  const out = {} as Record<string, number>;
  const problems: string[] = [];
  for (const key of NUMERIC_KEYS) {
    const value = raw[key];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      problems.push(`${key}: expected finite number, got ${JSON.stringify(value)}`);
      continue;
    }
    out[key] = value;
  }
  if (problems.length > 0) {
    throw new Error(`invalid thresholds in ${origin}:\n  ${problems.join("\n  ")}`);
  }
  const slotMode = raw.detection_slot_mode;
  if (slotMode !== "dow_hour" && slotMode !== "hour") {
    throw new Error(`detection_slot_mode must be "dow_hour" or "hour", got ${JSON.stringify(slotMode)}`);
  }
  const exportDir = raw.export_dir;
  if (typeof exportDir !== "string" || exportDir.trim().length === 0) {
    throw new Error(`export_dir must be a non-empty string, got ${JSON.stringify(exportDir)}`);
  }
  const t = { ...out, detection_slot_mode: slotMode, export_dir: exportDir } as unknown as Thresholds;
  if (t.geohash_max_precision < 1 || t.geohash_max_precision > 12) {
    throw new Error(`geohash_max_precision must be in [1,12] (privacy cap, D-007)`);
  }
  if (t.bucket_minutes <= 0) throw new Error("bucket_minutes must be > 0");
  if (t.silent_coverage_min_ratio < 0 || t.silent_coverage_min_ratio > 1) {
    throw new Error("silent_coverage_min_ratio must be in [0,1]");
  }
  if (t.detection_alpha <= 0 || t.detection_alpha > 1) {
    throw new Error("detection_alpha must be in (0,1]");
  }
  if (t.detection_sigma_floor <= 0) throw new Error("detection_sigma_floor must be > 0");
  if (t.export_interval_seconds <= 0) throw new Error("export_interval_seconds must be > 0");
  if (t.export_status_history_hours <= 0) throw new Error("export_status_history_hours must be > 0");
  if (t.export_activity_hours <= 0) throw new Error("export_activity_hours must be > 0");
  if (t.export_activity_days <= 0) throw new Error("export_activity_days must be > 0");
  if (t.export_anomalies_hours <= 0) throw new Error("export_anomalies_hours must be > 0");
  if (t.export_history_max_segments < 1) throw new Error("export_history_max_segments must be >= 1");
  if (t.health_max_probe_age_seconds <= 0) throw new Error("health_max_probe_age_seconds must be > 0");
  if (t.health_max_export_age_seconds <= 0) throw new Error("health_max_export_age_seconds must be > 0");
  if (t.public_cache_seconds < 0) throw new Error("public_cache_seconds must be >= 0");
  if (t.backup_keep_days < 1) throw new Error("backup_keep_days must be >= 1");
  if (t.backup_interval_hours <= 0) throw new Error("backup_interval_hours must be > 0");
  return t;
}

export function loadConfig(configPath = defaultConfigPath()): AppConfig {
  const parsed = JSON.parse(readFileSync(configPath, "utf8")) as Record<string, unknown>;
  const thresholds = parseThresholds(parsed, configPath);
  const userAgent =
    typeof parsed.user_agent === "string" && parsed.user_agent.trim().length > 0
      ? parsed.user_agent.trim()
      : "bitchat-pulse/0.1 (unofficial, passive read-only)";
  const dbFromEnv = process.env.PULSE_DB;
  const configuredDb = typeof parsed.db_path === "string" ? parsed.db_path : "collector/data/pulse.db";
  const dbPath = dbFromEnv ? resolve(dbFromEnv) : resolve(REPO_ROOT, configuredDb);
  return { thresholds, userAgent, dbPath, configPath };
}
