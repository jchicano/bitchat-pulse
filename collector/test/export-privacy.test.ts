import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { REPO_ROOT } from "../src/config.js";
import { writeExport } from "../src/export/atomic.js";
import { buildExport, type ExportPayloads } from "../src/export/payload.js";
import { openDb } from "../src/store/db.js";
import { Store } from "../src/store/store.js";
import { testThresholds } from "./helpers.js";

const NOW = Math.floor(Date.UTC(2026, 0, 5, 13, 0, 0) / 1000);

// Exact key names that would indicate raw event material. `events` or
// `baseline_events` are aggregates and must not be rejected, hence exact match.
const FORBIDDEN_KEYS = new Set([
  "id",
  "ids",
  "event_id",
  "eventid",
  "pubkey",
  "public_key",
  "pub_key",
  "sig",
  "signature",
  "content",
  "message",
  "msg",
  "nick",
  "nickname",
  "author",
  "tags",
  "secret",
  "nsec",
  "npub",
  "private_key",
]);

const FORBIDDEN_VALUE = /^(?:[0-9a-f]{64}|n(?:sec|pub)1[0-9a-z]+)$/i;

interface Entry {
  path: string;
  key: string | null;
  value: unknown;
}

function walk(value: unknown, path: string, key: string | null, out: Entry[]): void {
  out.push({ path, key, value });
  if (Array.isArray(value)) {
    value.forEach((item, index) => walk(item, `${path}[${index}]`, null, out));
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const [childKey, child] of Object.entries(value)) {
      walk(child, `${path}.${childKey}`, childKey, out);
    }
  }
}

function entriesOf(filePath: string): Entry[] {
  const out: Entry[] = [];
  walk(JSON.parse(readFileSync(filePath, "utf8")), filePath, null, out);
  return out;
}

function assertPrivacy(entries: readonly Entry[]): void {
  const problems: string[] = [];
  for (const entry of entries) {
    if (entry.key !== null && FORBIDDEN_KEYS.has(entry.key.toLowerCase())) {
      problems.push(`${entry.path}: forbidden key "${entry.key}"`);
    }
    if (typeof entry.value === "string" && FORBIDDEN_VALUE.test(entry.value)) {
      problems.push(`${entry.path}: forbidden value "${entry.value}"`);
    }
  }
  expect(problems).toEqual([]);
}

function sampleExport(): ExportPayloads {
  const store = new Store(openDb(":memory:"));
  store.insertStatus({
    relay: "wss://relay.example",
    evaluatedAt: NOW - 60,
    status: "OK",
    reasonCode: "healthy",
    details: {},
  });
  store.flushBuckets([
    { relay: "wss://relay.example", geohash: "dr5re", kind: 20001, windowStart: NOW - 3600, count: 7 },
    { relay: "wss://relay.example", geohash: "dr5rf", kind: 20001, windowStart: NOW - 3600, count: 2 },
    { relay: "wss://relay.example", geohash: "u4pru", kind: 20000, windowStart: NOW - 86400, count: 9 },
  ]);
  store.upsertAnomaly({
    geohash: "dr5re",
    kind: 20001,
    windowStart: NOW - 1800,
    events: 12,
    baselineEvents: 4,
    score: 4.5,
    state: "pico",
    reason: "ok",
    detectedAt: NOW - 1700,
  });
  store.upsertAnomaly({
    geohash: "dr5re",
    kind: 20001,
    windowStart: NOW - 2400,
    events: 7,
    baselineEvents: 4,
    score: 1.5,
    state: "no_concluyente",
    reason: "insufficient_healthy_relays",
    detectedAt: NOW - 2300,
  });
  const thresholds = testThresholds();
  return buildExport(store, thresholds, { nowSec: NOW, collectorVersion: "0.1.0-test" });
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("public export privacy", () => {
  it("contains no forbidden keys or raw identifiers in any generated file", () => {
    const dir = mkdtempSync(join(tmpdir(), "pulse-privacy-"));
    dirs.push(dir);
    writeExport(dir, sampleExport());
    for (const file of readdirSync(dir)) assertPrivacy(entriesOf(join(dir, file)));
  });

  it("never publishes a cell below K, a finer geohash or an inconclusive anomaly", () => {
    const payloads = sampleExport();
    const k = payloads.activity.k_min_events;
    const precision = payloads.activity.geohash_max_precision;

    expect(payloads.activity.cells.length).toBeGreaterThan(0);
    for (const cell of payloads.activity.cells) {
      expect(cell.events_24h).toBeGreaterThanOrEqual(k);
      expect(cell.events_7d).toBeGreaterThanOrEqual(k);
      expect(cell.geohash.length).toBeLessThanOrEqual(precision);
    }
    expect(payloads.activity.cells.map((c) => c.geohash)).not.toContain("dr5rf");

    for (const anomaly of payloads.anomalies.anomalies) {
      expect(anomaly.events).toBeGreaterThanOrEqual(k);
      expect(anomaly.geohash.length).toBeLessThanOrEqual(precision);
      expect(anomaly.reason).toBe("ok");
    }
    expect(payloads.anomalies.anomalies).toHaveLength(1);
  });

  it("keeps the committed examples free of forbidden material and below the thresholds", () => {
    const examplesDir = resolve(REPO_ROOT, "examples");
    const files = readdirSync(examplesDir).filter((file) => file.endsWith(".json"));
    expect(files.sort()).toEqual(["activity.json", "anomalies.json", "meta.json", "relays.geo.json", "status.json"]);
    for (const file of files) assertPrivacy(entriesOf(join(examplesDir, file)));

    const activity: unknown = JSON.parse(readFileSync(join(examplesDir, "activity.json"), "utf8"));
    const payload = activity as {
      k_min_events: number;
      geohash_max_precision: number;
      cells: { geohash: string; events_24h: number; events_7d: number }[];
    };
    for (const cell of payload.cells) {
      expect(cell.events_24h).toBeGreaterThanOrEqual(payload.k_min_events);
      expect(cell.events_7d).toBeGreaterThanOrEqual(payload.k_min_events);
      expect(cell.geohash.length).toBeLessThanOrEqual(payload.geohash_max_precision);
    }
  });
});
