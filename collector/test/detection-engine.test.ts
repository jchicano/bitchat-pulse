import { describe, expect, it } from "vitest";
import { runDetection } from "../src/detection/engine.js";
import { openDb } from "../src/store/db.js";
import { Store, type BucketIncrement } from "../src/store/store.js";
import { testThresholds } from "./helpers.js";

// Monday 2026-01-05, 12:00 UTC. All windows below stay inside the same hour,
// so `detection_slot_mode: "hour"` gives them a single baseline slot.
const BASE = Math.floor(Date.UTC(2026, 0, 5, 12, 0, 0) / 1000);
const W = (n: number): number => BASE + n * 300;

function makeStore(): Store {
  return new Store(openDb(":memory:"));
}

function seed(store: Store, rows: BucketIncrement[]): void {
  store.flushBuckets(rows);
}

function bucket(relay: string, windowStart: number, count: number, geohash = "dr5re", kind = 20001): BucketIncrement {
  return { relay, geohash, kind, windowStart, count };
}

const thresholds = testThresholds({
  bucket_minutes: 5,
  detection_alpha: 0.5,
  detection_sigma_floor: 0.5,
  detection_min_observations: 2,
  detection_z_threshold: 3,
  detection_min_absolute_events: 5,
  detection_health_tolerance_seconds: 300,
  detection_slot_mode: "hour",
});

const range = { from: W(0), to: W(3) + 300 };

describe("runDetection", () => {
  it("finds a real peak on a steady baseline and marks it pico when the relay is OK", () => {
    const store = makeStore();
    seed(store, [bucket("wss://a", W(0), 10), bucket("wss://a", W(1), 10), bucket("wss://a", W(2), 10)]);
    seed(store, [bucket("wss://a", W(3), 60)]);
    store.insertStatus({ relay: "wss://a", evaluatedAt: W(3), status: "OK", reasonCode: "healthy", details: {} });

    const { stats, candidates } = runDetection(store, thresholds, range, { nowSec: 1_800_000_000 });

    expect(stats.cells).toBe(1);
    expect(stats.windows).toBe(4);
    expect(stats.assessments).toBe(4);
    expect(stats.candidates).toBe(1);
    expect(stats.peaks).toBe(1);
    expect(stats.inconclusive).toBe(0);
    expect(stats.notPeak).toMatchObject({ no_baseline: 2, below_threshold: 1 });
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      geohash: "dr5re",
      kind: 20001,
      windowStart: W(3),
      events: 60,
      baselineEvents: 10,
      // sigma is floored at sqrt(mean) = sqrt(10): (60 - 10) / sqrt(10)
      score: 15.811,
      state: "pico",
      reason: "ok",
    });

    const stored = store.listAnomalies({ from: W(0), to: range.to });
    expect(stored).toHaveLength(1);
    expect(stored[0]?.detectedAt).toBe(1_800_000_000);
  });

  it("downgrades a peak to no_concluyente when a contributing relay was degraded", () => {
    const store = makeStore();
    seed(store, [bucket("wss://a", W(0), 10), bucket("wss://a", W(1), 10), bucket("wss://a", W(2), 10)]);
    seed(store, [bucket("wss://a", W(3), 60)]);
    store.insertStatus({ relay: "wss://a", evaluatedAt: W(3), status: "DEGRADADO", reasonCode: "slow_eose", details: {} });

    const { stats, candidates } = runDetection(store, thresholds, range);

    expect(stats.peaks).toBe(0);
    expect(stats.inconclusive).toBe(1);
    expect(candidates[0]?.state).toBe("no_concluyente");
    expect(candidates[0]?.reason).toBe("health:DEGRADADO:wss://a");
  });

  it("still gates when the relay failed inside the window and then recovered", () => {
    const store = makeStore();
    seed(store, [bucket("wss://a", W(0), 10), bucket("wss://a", W(1), 10), bucket("wss://a", W(2), 10)]);
    seed(store, [bucket("wss://a", W(3), 60)]);
    store.insertStatus({ relay: "wss://a", evaluatedAt: W(3) - 120, status: "DOWN", reasonCode: "connection_refused", details: {} });
    store.insertStatus({ relay: "wss://a", evaluatedAt: W(3) + 120, status: "OK", reasonCode: "healthy", details: {} });

    const { candidates } = runDetection(store, thresholds, range);
    expect(candidates[0]?.state).toBe("no_concluyente");
    expect(candidates[0]?.reason).toBe("health:DOWN:wss://a");
  });

  it("keeps the peak but flags contributors whose health was not measured in the window", () => {
    const store = makeStore();
    seed(store, [bucket("wss://a", W(0), 10), bucket("wss://a", W(1), 10), bucket("wss://a", W(2), 10)]);
    seed(store, [bucket("wss://a", W(3), 60)]);

    const { candidates } = runDetection(store, thresholds, range);
    expect(candidates[0]?.state).toBe("pico");
    expect(candidates[0]?.reason).toBe("health_unknown:1");
  });

  it("never reports a peak while the slot is cold", () => {
    const store = makeStore();
    seed(store, [bucket("wss://a", W(0), 10), bucket("wss://a", W(1), 10), bucket("wss://a", W(2), 10)]);
    seed(store, [bucket("wss://a", W(3), 60)]);

    const cold = testThresholds({ ...thresholds, detection_min_observations: 6 });
    const { stats, candidates } = runDetection(store, cold, range);
    expect(candidates).toHaveLength(0);
    expect(stats.peaks).toBe(0);
    expect(stats.notPeak.no_baseline).toBe(4);
  });

  it("observes zero-event windows between active ones, so silence is part of the baseline", () => {
    const store = makeStore();
    // "zeros" is silent at W(1); "other" keeps that window in the dataset.
    seed(store, [bucket("wss://b", W(0), 10, "zeros"), bucket("wss://b", W(2), 60, "zeros")]);
    seed(store, [bucket("wss://c", W(1), 1, "other")]);

    const { candidates } = runDetection(store, thresholds, range);
    const hit = candidates.find((c) => c.geohash === "zeros");
    expect(hit).toBeDefined();
    expect(hit?.windowStart).toBe(W(2));
    // alpha 0.5: 10 -> 5 after observing 0; variance 25 -> sigma 5 -> score (60-5)/5 = 11
    expect(hit?.baselineEvents).toBe(5);
    expect(hit?.score).toBe(11);
  });

  it("is idempotent: re-running updates in place instead of duplicating rows", () => {
    const store = makeStore();
    seed(store, [bucket("wss://a", W(0), 10), bucket("wss://a", W(1), 10), bucket("wss://a", W(2), 10)]);
    seed(store, [bucket("wss://a", W(3), 60)]);

    runDetection(store, thresholds, range, { nowSec: 1000 });
    runDetection(store, thresholds, range, { nowSec: 2000 });

    const stored = store.listAnomalies({ from: W(0), to: range.to });
    expect(stored).toHaveLength(1);
    expect(stored[0]?.detectedAt).toBe(2000);
  });

  it("does not write when dryRun is set", () => {
    const store = makeStore();
    seed(store, [bucket("wss://a", W(0), 10), bucket("wss://a", W(1), 10), bucket("wss://a", W(2), 10)]);
    seed(store, [bucket("wss://a", W(3), 60)]);

    const { stats, candidates } = runDetection(store, thresholds, range, { dryRun: true });
    expect(candidates).toHaveLength(1);
    expect(stats.stored).toBe(0);
    expect(store.listAnomalies({ from: W(0), to: range.to })).toHaveLength(0);
  });

  it("returns empty stats for a range with no buckets", () => {
    const store = makeStore();
    const { stats, candidates } = runDetection(store, thresholds, range);
    expect(candidates).toHaveLength(0);
    expect(stats).toMatchObject({ windows: 0, cells: 0, assessments: 0, candidates: 0 });
  });

  it("filters by range", () => {
    const store = makeStore();
    seed(store, [bucket("wss://a", W(0), 10), bucket("wss://a", W(1), 10), bucket("wss://a", W(2), 10)]);
    seed(store, [bucket("wss://a", W(3), 60)]);

    const { stats } = runDetection(store, thresholds, { from: W(0), to: W(2) });
    expect(stats.windows).toBe(2);
    expect(stats.candidates).toBe(0);
  });
});
