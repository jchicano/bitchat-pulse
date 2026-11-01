import { dirname, resolve } from "node:path";
import { REPO_ROOT, type AppConfig } from "./config.js";

/**
 * Deployment knobs come from the environment (phase 4); numeric thresholds stay
 * in the JSON config. Nothing here has a secret: paths, port and CORS origin.
 */
export interface DeployConfig {
  publicDir: string;
  backupDir: string;
  host: string;
  port: number;
  /** Exact browser origin allowed to read /data; null means no CORS header. */
  corsOrigin: string | null;
}

const DEFAULT_PORT = 8080;

function envPath(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return resolve(trimmed && trimmed.length > 0 ? trimmed : fallback);
}

function parsePort(value: string | undefined): number {
  const raw = value?.trim();
  if (!raw) return DEFAULT_PORT;
  if (!/^\d+$/.test(raw)) throw new Error(`PULSE_PORT must be an integer, got ${JSON.stringify(value)}`);
  const port = Number.parseInt(raw, 10);
  if (port < 1 || port > 65535) throw new Error(`PULSE_PORT must be in [1,65535], got ${port}`);
  return port;
}

function parseOrigin(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  if (!/^https?:\/\/[^\s,/]+\/?$/.test(raw)) {
    throw new Error(`PULSE_CORS_ORIGIN must be one http(s) origin, got ${JSON.stringify(value)}`);
  }
  return raw.replace(/\/$/, "");
}

export function resolveDeployConfig(
  config: AppConfig,
  env: NodeJS.ProcessEnv = process.env,
): DeployConfig {
  return {
    publicDir: envPath(env.PULSE_PUBLIC_DIR, resolve(REPO_ROOT, config.thresholds.export_dir)),
    backupDir: envPath(env.PULSE_BACKUP_DIR, resolve(dirname(config.dbPath), "backups")),
    host: env.PULSE_HOST?.trim() || "0.0.0.0",
    port: parsePort(env.PULSE_PORT),
    corsOrigin: parseOrigin(env.PULSE_CORS_ORIGIN),
  };
}
