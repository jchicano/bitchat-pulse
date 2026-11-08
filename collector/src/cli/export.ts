import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig, REPO_ROOT, type AppConfig } from "../config.js";
import { writeExport } from "../export/atomic.js";
import { buildExport, type ExportPayloads } from "../export/payload.js";
import { openDb } from "../store/db.js";
import { Store } from "../store/store.js";
import { intFlag, stringFlag } from "./args.js";

export function collectorVersion(): string {
  const pkgPath = resolve(REPO_ROOT, "collector", "package.json");
  const parsed: unknown = JSON.parse(readFileSync(pkgPath, "utf8"));
  if (parsed === null || typeof parsed !== "object" || !("version" in parsed)) {
    throw new Error(`collector/package.json has no version field (${pkgPath})`);
  }
  const version = (parsed as { version: unknown }).version;
  if (typeof version !== "string" || version.length === 0) {
    throw new Error(`collector/package.json version must be a string (${pkgPath})`);
  }
  return version;
}

export interface ExportOnceResult {
  outDir: string;
  generatedAt: string;
  payloads: ExportPayloads;
}

/** Builds and writes one export pass. Shared by the CLI and `serve`. */
export function exportOnce(
  config: AppConfig,
  outDir: string,
  nowSec: number,
  version: string,
): ExportOnceResult {
  const db = openDb(config.dbPath);
  const store = new Store(db);
  try {
    const payloads = buildExport(store, config.thresholds, { nowSec, collectorVersion: version });
    writeExport(outDir, payloads);
    return { outDir, generatedAt: payloads.meta.generated_at, payloads };
  } finally {
    db.close();
  }
}

/**
 * `export`: writes the public JSON files once, or every N seconds with
 * `--every`. The DB is opened per pass so a long-running loop always reads the
 * latest buckets. No HTTP server: a static host or `serve` does the scheduling.
 */
export function runExport(flags: Record<string, string | boolean>): void {
  const config = loadConfig();
  const outRaw = stringFlag(flags, "out") ?? config.thresholds.export_dir;
  const outDir = resolve(REPO_ROOT, outRaw);
  const every = intFlag(flags, "every");
  if (every !== null && every <= 0) throw new Error(`--every must be > 0, got ${every}`);
  const version = collectorVersion();

  const once = (): void => {
    const nowSec = Math.floor(Date.now() / 1000);
    const result = exportOnce(config, outDir, nowSec, version);
    const { counts } = result.payloads.meta;
    const files = result.payloads.relaysGeo ? 5 : 4;
    process.stdout.write(
      `Exported ${files} files to ${outDir} at ${result.generatedAt}: ` +
        `${counts.relays} relays (${counts.history_relays} with history), ` +
        `${counts.cells} cells, ${counts.anomalies} anomalies\n`,
    );
  };

  once();
  if (every !== null) {
    process.stdout.write(`Re-exporting every ${every}s (Ctrl-C to stop).\n`);
    setInterval(() => {
      try {
        once();
      } catch (error) {
        process.stderr.write(`export failed: ${error instanceof Error ? error.message : String(error)}\n`);
      }
    }, every * 1000);
  }
}
