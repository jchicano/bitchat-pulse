import Database from "better-sqlite3";
import { mkdtempSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { backupDatabase } from "../src/backup/backup.js";
import { openDb } from "../src/store/db.js";
import { Store } from "../src/store/store.js";

const NOW_MS = Date.UTC(2026, 0, 5, 13, 0, 0);
const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "pulse-backup-"));
  dirs.push(dir);
  return dir;
}

function seededDb(dir: string): string {
  const dbPath = join(dir, "pulse.db");
  const db = openDb(dbPath);
  new Store(db).flushBuckets([
    { relay: "wss://a", geohash: "dr5re", kind: 20001, windowStart: 1_700_000_000, count: 7 },
  ]);
  db.close();
  return dbPath;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("backupDatabase", () => {
  it("copies the database online and the copy is valid and queryable", async () => {
    const dir = tempDir();
    const dbPath = seededDb(dir);
    const outDir = join(dir, "backups");

    const result = await backupDatabase(dbPath, outDir, 7, NOW_MS);
    expect(result.file).toBe(join(outDir, "pulse-20260105T130000Z.db"));
    expect(result.bytes).toBeGreaterThan(0);
    expect(result.removed).toEqual([]);

    const copy = new Database(result.file, { readonly: true });
    try {
      expect(copy.pragma("integrity_check", { simple: true })).toBe("ok");
      const row = copy.prepare(`SELECT SUM(event_count) AS total FROM activity_buckets`).get() as {
        total: number;
      };
      expect(row.total).toBe(7);
    } finally {
      copy.close();
    }
  });

  it("removes only expired files that match the backup naming pattern", async () => {
    const dir = tempDir();
    const dbPath = seededDb(dir);
    const outDir = join(dir, "backups");
    await backupDatabase(dbPath, outDir, 7, NOW_MS - 10 * 86_400_000);

    const old = readdirSync(outDir)[0];
    expect(old).toMatch(/^pulse-\d{8}T\d{6}Z\.db$/);
    const oldPath = join(outDir, old as string);
    const oldDate = new Date((NOW_MS - 10 * 86_400_000) / 1000);
    utimesSync(oldPath, oldDate, oldDate);

    const keep = join(outDir, "keep-me.db");
    writeFileSync(keep, "not a backup");

    const result = await backupDatabase(dbPath, outDir, 7, NOW_MS);
    expect(result.removed).toEqual([old]);
    expect(readdirSync(outDir).sort()).toEqual([keep.split("/").pop() as string, "pulse-20260105T130000Z.db"].sort());
    expect(statSync(keep).isFile()).toBe(true);
  });

  it("rejects a zero retention and a missing source database", async () => {
    const dir = tempDir();
    await expect(backupDatabase(join(dir, "pulse.db"), join(dir, "out"), 0, NOW_MS)).rejects.toThrow(/keepDays/);
    await expect(backupDatabase(join(dir, "nope.db"), join(dir, "out"), 7, NOW_MS)).rejects.toThrow();
  });
});
