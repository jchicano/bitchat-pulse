import { describe, expect, it } from "vitest";
import { buildExport } from "../src/export/payload.js";
import { openDb } from "../src/store/db.js";
import { Store, type BucketIncrement } from "../src/store/store.js";
import { makeProbe, testThresholds } from "./helpers.js";

// Monday 2026-01-05 13:00 UTC.
const NOW = Math.floor(Date.UTC(2026, 0, 5, 13, 0, 0) / 1000);
const HOUR = 3600;

function makeStore(): Store {
  return new Store(openDb(":memory:"));
}

function bucket(
  relay: string,
  windowStart: number,
  count: number,
  geohash = "dr5re",
  kind = 20001,
): BucketIncrement {
  return { relay, geohash, kind, windowStart, count };
}

function seed(store: Store): void {
  store.insertProbe(
    makeProbe({ relay: "wss://a", probedAt: NOW - 60, software: "strfry", version: "1.2.3" }),
  );
  store.insertStatus({
    relay: "wss://a",
    evaluatedAt: NOW - 900,
    status: "OK",
    reasonCode: "healthy",
    details: { events_in_window: 7, coverage_seconds: 1800 },
  });
  store.insertStatus({
    relay: "wss://a",
    evaluatedAt: NOW - 600,
    status: "DEGRADADO",
    reasonCode: "slow_eose",
    details: {},
  });
  store.insertStatus({
    relay: "wss://a",
    evaluatedAt: NOW - 300,
    status: "DEGRADADO",
    reasonCode: "slow_eose",
    details: { events_in_window: 7, coverage_seconds: 1800 },
  });
  store.insertStatus({
    relay: "wss://b",
    evaluatedAt: NOW - 500,
    status: "DOWN",
    reasonCode: "unreachable",
    details: {},
  });

  const noon = NOW - HOUR;
  // dr5re: 7 events in the last 24h, all in the 12:00 hour.
  store.flushBuckets([
    bucket("wss://a", noon, 3),
    bucket("wss://b", noon, 2),
    bucket("wss://a", noon + 300, 2),
    // dr5rf: 2 events, below K in both windows -> suppressed.
    bucket("wss://a", noon, 2, "dr5rf"),
    // u4prv: active two days ago, quiet today -> suppressed by the 24h rule.
    bucket("wss://a", NOW - 2 * 86400, 10, "u4prv"),
    // u4pru: exactly K events in both windows.
    bucket("wss://a", noon, 5, "u4pru"),
  ]);

  store.upsertAnomaly({
    geohash: "dr5re",
    kind: 20001,
    windowStart: NOW - 1800,
    events: 20,
    baselineEvents: 5,
    score: 6.7,
    state: "pico",
    reason: "ok",
    detectedAt: NOW - 1700,
  });
  // Inconclusive candidates must not leak into the public file.
  store.upsertAnomaly({
    geohash: "dr5re",
    kind: 20001,
    windowStart: NOW - 2400,
    events: 9,
    baselineEvents: 4,
    score: 2.5,
    state: "no_concluyente",
    reason: "insufficient_healthy_relays",
    detectedAt: NOW - 2300,
  });
  // A stored peak below K (should not happen if detect ran, but defence in depth).
  store.upsertAnomaly({
    geohash: "u4pru",
    kind: 20001,
    windowStart: NOW - 3000,
    events: 3,
    baselineEvents: 1,
    score: 2,
    state: "pico",
    reason: "ok",
    detectedAt: NOW - 2900,
  });
}

function exportNow(store: Store, overrides: Parameters<typeof testThresholds>[0] = {}) {
  return buildExport(store, testThresholds({ export_activity_hours: 24, export_activity_days: 7, ...overrides }), {
    nowSec: NOW,
    collectorVersion: "0.1.0-test",
  });
}

describe("buildExport status", () => {
  it("publishes the current state, probe metrics and merged history segments", () => {
    const store = makeStore();
    seed(store);
    const { status } = exportNow(store);

    expect(status.generated_at).toBe("2026-01-05T13:00:00.000Z");
    expect(status.relays.map((r) => r.relay)).toEqual(["wss://a", "wss://b"]);
    expect(status.relays[0]).toMatchObject({
      relay: "wss://a",
      status: "DEGRADADO",
      reason: "slow_eose",
      handshake_ms: 100,
      eose_ms: 50,
      software: "strfry",
      version: "1.2.3",
      events_in_window: 7,
      coverage_seconds: 1800,
    });
    expect(status.relays[0]?.evaluated_at).toBe("2026-01-05T12:55:00.000Z");
    expect(status.relays[1]).toMatchObject({ relay: "wss://b", status: "DOWN", handshake_ms: null });

    const historyA = status.history.find((h) => h.relay === "wss://a");
    expect(historyA?.segments).toEqual([
      { from: "2026-01-05T12:45:00.000Z", to: "2026-01-05T12:50:00.000Z", status: "OK", reason: "healthy" },
      {
        from: "2026-01-05T12:50:00.000Z",
        to: "2026-01-05T12:55:00.000Z",
        status: "DEGRADADO",
        reason: "slow_eose",
      },
    ]);
    const historyB = status.history.find((h) => h.relay === "wss://b");
    expect(historyB?.segments).toHaveLength(1);
    expect(historyB?.segments[0]).toMatchObject({ status: "DOWN", reason: "unreachable" });
  });

  it("caps history segments per relay, keeping the most recent ones", () => {
    const store = makeStore();
    seed(store);
    const { status } = exportNow(store, { export_history_max_segments: 1 });
    const historyA = status.history.find((h) => h.relay === "wss://a");
    expect(historyA?.segments).toHaveLength(1);
    expect(historyA?.segments[0]?.status).toBe("DEGRADADO");
  });
});

describe("buildExport activity", () => {
  it("aggregates per cell, applies K to both windows and sorts deterministically", () => {
    const store = makeStore();
    seed(store);
    const { activity } = exportNow(store);

    expect(activity.geohash_max_precision).toBe(5);
    expect(activity.k_min_events).toBe(5);
    expect(activity.cells.map((c) => c.geohash)).toEqual(["dr5re", "u4pru"]);

    const cell = activity.cells[0];
    expect(cell).toMatchObject({ geohash: "dr5re", kind: 20001, events_24h: 7, events_7d: 7 });
    expect(cell?.hours_24h).toEqual([{ hour_start: "2026-01-05T12:00:00.000Z", events: 7 }]);
    expect(cell?.days_7d).toEqual([{ day_start: "2026-01-05T00:00:00.000Z", events: 7 }]);

    // u4prv has 10 events in the 7d window but none in the last 24h: suppressed.
    expect(activity.cells.find((c) => c.geohash === "u4prv")).toBeUndefined();
    // dr5rf has 2 events in both windows: below K.
    expect(activity.cells.find((c) => c.geohash === "dr5rf")).toBeUndefined();
  });

  it("merges cells that collapse to the same coarser public geohash", () => {
    const store = makeStore();
    seed(store);
    const { activity } = exportNow(store, { geohash_max_precision: 4 });

    expect(activity.geohash_max_precision).toBe(4);
    const merged = activity.cells.find((c) => c.geohash === "dr5r" && c.kind === 20001);
    // dr5re (7) + dr5rf (2): the 2-event cell is no longer below K once merged.
    expect(merged).toMatchObject({ geohash: "dr5r", events_24h: 9, events_7d: 9 });
    expect(activity.cells.some((c) => c.geohash.length > 4)).toBe(false);
  });

  it("never emits more than five characters even if the collector allows more (D-007)", () => {
    const store = makeStore();
    seed(store);
    const { activity } = exportNow(store, { geohash_max_precision: 7 });
    expect(activity.geohash_max_precision).toBe(5);
    for (const cell of activity.cells) expect(cell.geohash.length).toBeLessThanOrEqual(5);
  });
});

describe("buildExport anomalies", () => {
  it("publishes only conclusive peaks inside the window, never inconclusive candidates", () => {
    const store = makeStore();
    seed(store);
    const { anomalies } = exportNow(store);

    expect(anomalies.anomalies).toHaveLength(1);
    expect(anomalies.anomalies[0]).toEqual({
      geohash: "dr5re",
      kind: 20001,
      window_start: "2026-01-05T12:30:00.000Z",
      events: 20,
      baseline_events: 5,
      score: 6.7,
      reason: "ok",
    });
  });

  it("drops peaks older than the export window", () => {
    const store = makeStore();
    seed(store);
    const { anomalies } = exportNow(store, { export_anomalies_hours: 0.25 });
    expect(anomalies.anomalies).toHaveLength(0);
  });
});

describe("buildExport meta", () => {
  it("reports deterministic counts and the contract version", () => {
    const store = makeStore();
    seed(store);
    const { meta } = exportNow(store);
    expect(meta).toMatchObject({
      schema_version: "1",
      collector_version: "0.1.0-test",
      geohash_max_precision: 5,
      k_min_events: 5,
      counts: { relays: 2, history_relays: 2, cells: 2, anomalies: 1 },
    });
    expect(meta.window).toEqual({ from: "2026-01-04T13:00:00.000Z", to: "2026-01-05T13:00:00.000Z" });
  });
});
