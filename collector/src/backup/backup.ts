import Database from "better-sqlite3";
import { mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";

export interface BackupResult {
  file: string;
  bytes: number;
  removed: string[];
}

const BACKUP_PATTERN = /^pulse-\d{8}T\d{6}Z\.db$/;

function backupName(nowMs: number): string {
  const stamp = new Date(nowMs).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return `pulse-${stamp}.db`;
}

/**
 * Online copy with SQLite's backup API: the collector can keep writing while
 * the copy is taken. Retention deletes only files that match our own naming
 * pattern, so a stray file in the backup directory is never removed.
 */
export async function backupDatabase(
  dbPath: string,
  outDir: string,
  keepDays: number,
  nowMs = Date.now(),
): Promise<BackupResult> {
  if (keepDays < 1) throw new Error("keepDays must be >= 1");
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, backupName(nowMs));

  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    await db.backup(file);
  } finally {
    db.close();
  }

  const cutoffMs = nowMs - keepDays * 86_400_000;
  const removed: string[] = [];
  for (const name of readdirSync(outDir)) {
    if (!BACKUP_PATTERN.test(name)) continue;
    const path = join(outDir, name);
    if (statSync(path).mtimeMs < cutoffMs) {
      unlinkSync(path);
      removed.push(name);
    }
  }

  return { file, bytes: statSync(file).size, removed };
}
