import { resolve } from "node:path";
import { backupDatabase } from "../backup/backup.js";
import { loadConfig, REPO_ROOT } from "../config.js";
import { resolveDeployConfig } from "../deploy.js";
import { intFlag, stringFlag } from "./args.js";

/**
 * `backup`: one online SQLite copy plus retention. Meant for cron or for the
 * `serve` daemon; it never stops the collector and never deletes unknown files.
 */
export async function runBackup(flags: Record<string, string | boolean>): Promise<void> {
  const config = loadConfig();
  const deploy = resolveDeployConfig(config);
  const outRaw = stringFlag(flags, "out") ?? deploy.backupDir;
  const outDir = resolve(REPO_ROOT, outRaw);
  const keep = intFlag(flags, "keep") ?? config.thresholds.backup_keep_days;
  const result = await backupDatabase(config.dbPath, outDir, keep);
  process.stdout.write(
    `Backup written: ${result.file} (${result.bytes} bytes, keep ${keep} days)` +
      (result.removed.length > 0 ? `\nRemoved ${result.removed.length} old backup(s).` : "") +
      "\n",
  );
}
