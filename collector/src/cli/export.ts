import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig, REPO_ROOT } from "../config.js";
import { writeExport } from "../export/atomic.js";
import { buildExport } from "../export/payload.js";
import { openDb } from "../store/db.js";
import { Store } from "../store/store.js";
import { intFlag, stringFlag } from "./args.js";

function collectorVersion(): string {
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

/**
 * `export`: writes the public JSON files once, or every N seconds with
 * `--every`. The DB is opened per pass so a long-running loop always reads the
 * latest buckets. No HTTP server: a static host or a systemd timer does the
 * scheduling in phase 4.
 */
export function runExport(flags: Record<string, string | boolean>): void {
  const config = loadConfig();
  const outRaw = stringFlag(flags, "out") ?? config.thresholds.export_dir;
  const outDir = resolve(REPO_ROOT, outRaw);
  const every = intFlag(flags, "every");
  if (every !== null && every <= 0) throw new Error(`--every must be > 0, got ${every}`);
  const version = collectorVersion();

  const once = (): void => {
    const db = openDb(config.dbPath);
    const store = new Store(db);
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const payloads = buildExport(store, config.thresholds, { nowSec, collectorVersion: version });
      writeExport(outDir, payloads);
      const { counts, generated_at: generatedAt } = payloads.meta;
      process.stdout.write(
        `Exported 4 files to ${outDir} at ${generatedAt}: ` +
          `${counts.relays} relays (${counts.history_relays} with history), ` +
          `${counts.cells} cells, ${counts.anomalies} anomalies\n`,
      );
    } finally {
      db.close();
    }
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
