import { spawn, type ChildProcess } from "node:child_process";
import { resolve } from "node:path";
import { backupDatabase } from "../backup/backup.js";
import { intFlag } from "../cli/args.js";
import { collectorVersion, exportOnce } from "../cli/export.js";
import { probeOnce } from "../cli/probe.js";
import { selectRelays } from "../cli/select.js";
import { loadConfig, REPO_ROOT, type AppConfig } from "../config.js";
import { resolveDeployConfig } from "../deploy.js";
import { createLogger, type Logger } from "../log.js";
import { buildHealth } from "./health.js";
import { startPublicServer } from "./http.js";

interface ServeState {
  collectorRunning: boolean;
}

function logLevel(): "debug" | "info" | "warn" | "error" {
  const level = process.env.PULSE_LOG_LEVEL;
  return level === "debug" || level === "warn" || level === "error" ? level : "info";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

/**
 * `serve`: one process for deployment (phase 4). It serves /healthz and the
 * public JSON, runs the prober, exporter and backups on their configured
 * intervals, and supervises `collect` as a child process. One container, one
 * volume, no HTTP server dependency.
 */
export async function runServe(flags: Record<string, string | boolean>): Promise<void> {
  const config: AppConfig = loadConfig();
  const deploy = resolveDeployConfig(config);
  const log: Logger = createLogger(logLevel());
  const version = collectorVersion();
  const limit = intFlag(flags, "limit");
  const noCollect = flags["no-collect"] === true;
  const noProbe = flags["no-probe"] === true;
  const relays = selectRelays(limit === null ? {} : { limit: String(limit) });
  const state: ServeState = { collectorRunning: false };
  const timers = new Set<NodeJS.Timeout>();
  let child: ChildProcess | null = null;
  let stopping = false;

  const makeHealth = () =>
    buildHealth({
      dbPath: config.dbPath,
      publicDir: deploy.publicDir,
      collectorRunning: state.collectorRunning,
      thresholds: config.thresholds,
      nowSec: Math.floor(Date.now() / 1000),
    });

  // Write the JSON once before listening so /data never starts empty on boot.
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const result = exportOnce(config, deploy.publicDir, nowSec, version);
    log.info("export written", { dir: deploy.publicDir, generated_at: result.generatedAt });
  } catch (error) {
    log.error("initial export failed", { error: String(error) });
  }

  const { server, port } = await startPublicServer(
    {
      publicDir: deploy.publicDir,
      port: deploy.port,
      corsOrigin: deploy.corsOrigin,
      cacheSeconds: config.thresholds.public_cache_seconds,
      health: makeHealth,
      log,
    },
    deploy.host,
  );
  log.info("serve listening", {
    host: deploy.host,
    port,
    db: config.dbPath,
    public_dir: deploy.publicDir,
    backup_dir: deploy.backupDir,
    cors_origin: deploy.corsOrigin,
    relays: relays.length,
  });

  const schedule = (
    name: string,
    nextMs: () => number,
    fn: () => Promise<void>,
    immediate = true,
  ): void => {
    const run = async (): Promise<void> => {
      if (stopping) return;
      try {
        await fn();
      } catch (error) {
        log.error(`${name} failed`, { error: String(error) });
      }
      if (stopping) return;
      const timer = setTimeout(() => {
        timers.delete(timer);
        void run();
      }, nextMs());
      timers.add(timer);
    };
    if (immediate) {
      void run();
      return;
    }
    const timer = setTimeout(() => {
      timers.delete(timer);
      void run();
    }, nextMs());
    timers.add(timer);
  };

  const probeIntervalMs = (): number => {
    const base = config.thresholds.probe_interval_seconds * 1000;
    const jitter = config.thresholds.probe_jitter_ratio;
    return Math.max(1000, Math.round(base * (1 + jitter * (Math.random() * 2 - 1))));
  };

  const startCollector = (): void => {
    if (stopping || noCollect) return;
    const cli = resolve(REPO_ROOT, "collector", "dist", "cli", "index.js");
    const args = [cli, "collect"];
    if (limit !== null) args.push("--limit", String(limit));
    child = spawn(process.execPath, args, { stdio: "inherit", env: process.env });
    state.collectorRunning = true;
    log.info("collector child started", { pid: child.pid, limit });
    child.on("exit", (code, signal) => {
      state.collectorRunning = false;
      child = null;
      log.warn("collector child exited", { code, signal });
      if (!stopping) {
        const timer = setTimeout(() => {
          timers.delete(timer);
          startCollector();
        }, 5000);
        timers.add(timer);
      }
    });
  };

  if (!noProbe) {
    schedule("probe", probeIntervalMs, async () => {
      const result = await probeOnce(config, relays, log);
      log.info("probe finished", {
        relays: result.relayCount,
        seconds: Number(result.elapsedSeconds.toFixed(1)),
        counts: result.counts,
      });
    });
  }

  schedule(
    "export",
    () => config.thresholds.export_interval_seconds * 1000,
    async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const result = exportOnce(config, deploy.publicDir, nowSec, version);
      log.info("export written", { dir: deploy.publicDir, generated_at: result.generatedAt });
    },
    false,
  );

  schedule("backup", () => config.thresholds.backup_interval_hours * 3600 * 1000, async () => {
    const result = await backupDatabase(
      config.dbPath,
      deploy.backupDir,
      config.thresholds.backup_keep_days,
    );
    log.info("backup written", {
      file: result.file,
      bytes: result.bytes,
      removed: result.removed.length,
    });
  });

  startCollector();

  const shutdown = async (signal: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    log.info("serve stopping", { signal });
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    if (child) {
      const stoppingChild = child;
      await Promise.race([
        new Promise<void>((resolveExit) => {
          stoppingChild.once("exit", () => resolveExit());
          stoppingChild.kill("SIGTERM");
        }),
        sleep(8000),
      ]);
    }
    log.info("serve stopped");
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  // Keep the event loop alive while timers and the HTTP server are running.
  await new Promise<void>(() => undefined);
}
