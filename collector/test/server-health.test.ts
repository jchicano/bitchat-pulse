import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { makeProbe, testThresholds } from "./helpers.js";
import { openDb } from "../src/store/db.js";
import { Store } from "../src/store/store.js";
import { buildHealth } from "../src/server/health.js";
import { isoUtc } from "../src/export/payload.js";

const NOW = Math.floor(Date.UTC(2026, 0, 5, 13, 0, 0) / 1000);
const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "pulse-health-"));
  dirs.push(dir);
  return dir;
}

function seed(dir: string, opts: { probeAt?: number; openSession?: boolean } = {}): string {
  const dbPath = join(dir, "pulse.db");
  const db = openDb(dbPath);
  const store = new Store(db);
  store.insertProbe(makeProbe({ relay: "wss://a", probedAt: opts.probeAt ?? NOW - 30 }));
  store.flushBuckets([
    { relay: "wss://a", geohash: "dr5re", kind: 20001, windowStart: NOW - 300, count: 7 },
  ]);
  if (opts.openSession !== false) store.openSession("wss://a", NOW - 60);
  db.close();
  return dbPath;
}

function writeMeta(publicDir: string, at: number | null): void {
  if (at === null) return;
  mkdirSync(publicDir, { recursive: true });
  writeFileSync(join(publicDir, "meta.json"), JSON.stringify({ generated_at: isoUtc(at) }));
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("buildHealth", () => {
  it("reports ok when the collector is running, probes are fresh and an export exists", () => {
    const dir = tempDir();
    const publicDir = join(dir, "public");
    const dbPath = seed(dir);
    writeMeta(publicDir, NOW - 20);

    const { statusCode, body } = buildHealth({
      dbPath,
      publicDir,
      collectorRunning: true,
      thresholds: testThresholds({ health_max_probe_age_seconds: 600, health_max_export_age_seconds: 900 }),
      nowSec: NOW,
    });

    expect(statusCode).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.reasons).toEqual([]);
    expect(body.checks.collector).toMatchObject({
      running: true,
      open_sessions: 1,
      last_bucket_window: isoUtc(NOW - 300),
      bucket_age_seconds: 300,
    });
    expect(body.checks.prober).toMatchObject({ age_seconds: 30, max_age_seconds: 600 });
    expect(body.checks.export).toMatchObject({ age_seconds: 20, max_age_seconds: 900 });
    expect(body.checks.database.ok).toBe(true);
  });

  it("degrades when probes are stale", () => {
    const dir = tempDir();
    const publicDir = join(dir, "public");
    const dbPath = seed(dir, { probeAt: NOW - 1000 });
    writeMeta(publicDir, NOW - 10);

    const { statusCode, body } = buildHealth({
      dbPath,
      publicDir,
      collectorRunning: true,
      thresholds: testThresholds({ health_max_probe_age_seconds: 600, health_max_export_age_seconds: 900 }),
      nowSec: NOW,
    });

    expect(statusCode).toBe(503);
    expect(body.status).toBe("degraded");
    expect(body.reasons).toContain("probe_stale");
  });

  it("degrades when there is no export yet", () => {
    const dir = tempDir();
    const dbPath = seed(dir);
    const { statusCode, body } = buildHealth({
      dbPath,
      publicDir: join(dir, "missing"),
      collectorRunning: true,
      thresholds: testThresholds(),
      nowSec: NOW,
    });
    expect(statusCode).toBe(503);
    expect(body.reasons).toContain("export_stale");
    expect(body.checks.export.generated_at).toBeNull();
  });

  it("degrades when the collector process is not running or the DB is missing", () => {
    const dir = tempDir();
    const dbPath = seed(dir);
    writeMeta(join(dir, "public"), NOW - 10);
    const stopped = buildHealth({
      dbPath,
      publicDir: join(dir, "public"),
      collectorRunning: false,
      thresholds: testThresholds(),
      nowSec: NOW,
    });
    expect(stopped.body.reasons).toContain("collector_not_running");

    const missing = buildHealth({
      dbPath: join(dir, "nope.db"),
      publicDir: join(dir, "public"),
      collectorRunning: true,
      thresholds: testThresholds(),
      nowSec: NOW,
    });
    expect(missing.statusCode).toBe(503);
    expect(missing.body.checks.database.ok).toBe(false);
    expect(missing.body.reasons).toContain("database_unavailable");
  });

  it("treats an unparseable meta.json as no export", () => {
    const dir = tempDir();
    const publicDir = join(dir, "public");
    const dbPath = seed(dir);
    mkdirSync(publicDir, { recursive: true });
    writeFileSync(join(publicDir, "meta.json"), "{not json");
    const { body } = buildHealth({
      dbPath,
      publicDir,
      collectorRunning: true,
      thresholds: testThresholds(),
      nowSec: NOW,
    });
    expect(body.checks.export.generated_at).toBeNull();
    expect(body.reasons).toContain("export_stale");
  });
});
