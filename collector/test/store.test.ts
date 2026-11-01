import { describe, expect, it } from "vitest";
import { migrate, openDb } from "../src/store/db.js";
import { Store, type ProbeRecord } from "../src/store/store.js";
import { makeProbe } from "./helpers.js";

function probe(overrides: Partial<ProbeRecord> = {}): ProbeRecord {
  return makeProbe({ relay: "wss://a", probedAt: 1000, ...overrides });
}

describe("Store — activity buckets", () => {
  it("accumulates counts on conflict and sums windows", () => {
    const store = new Store(openDb(":memory:"));
    store.flushBuckets([{ relay: "wss://a", geohash: "dr5re", windowStart: 600, kind: 20000, count: 2 }]);
    store.flushBuckets([
      { relay: "wss://a", geohash: "dr5re", windowStart: 600, kind: 20000, count: 3 },
      { relay: "wss://a", geohash: "dr5re", windowStart: 900, kind: 20001, count: 1 },
      { relay: "wss://b", geohash: "dr5re", windowStart: 600, kind: 20000, count: 7 },
    ]);
    expect(store.sumEvents("wss://a", 600, 1200)).toBe(6);
    expect(store.sumEvents("wss://a", 600, 900)).toBe(5);
    expect(store.sumEvents("wss://b", 600, 900)).toBe(7);
    expect(store.sumEvents("wss://c", 600, 900)).toBe(0);
  });

  it("bucketTotals fills empty buckets with zeros", () => {
    const store = new Store(openDb(":memory:"));
    store.flushBuckets([{ relay: "wss://a", geohash: "dr5re", windowStart: 300, kind: 20000, count: 4 }]);
    expect(store.bucketTotals("wss://a", 0, 900, 300)).toEqual([0, 4, 0]);
  });

  it("flushing an empty batch is a no-op", () => {
    const store = new Store(openDb(":memory:"));
    expect(() => store.flushBuckets([])).not.toThrow();
  });
});

describe("Store — collector sessions and coverage", () => {
  it("merges overlapping sessions and clamps to the window", () => {
    const store = new Store(openDb(":memory:"));
    const first = store.openSession("wss://a", 100);
    store.closeSession(first, 200);
    const second = store.openSession("wss://a", 150);
    store.closeSession(second, 250);
    // [100,200] + [150,250] merged = 150s inside [100,250]
    expect(store.sessionCoverage("wss://a", 100, 250)).toBe(150);
    expect(store.sessionCoverage("wss://a", 0, 150)).toBe(50);
    expect(store.sessionCoverage("wss://a", 300, 400)).toBe(0);
  });

  it("treats an open session as covering until the end of the window", () => {
    const store = new Store(openDb(":memory:"));
    store.openSession("wss://a", 100);
    expect(store.sessionCoverage("wss://a", 0, 200)).toBe(100);
  });

  it("closes stale sessions left by an unclean shutdown", () => {
    const store = new Store(openDb(":memory:"));
    store.openSession("wss://a", 100);
    store.closeOpenSessions("wss://a", 150);
    // The stale session now covers [100,150] = 50s instead of running forever.
    expect(store.sessionCoverage("wss://a", 0, 400)).toBe(50);
  });
});

describe("Store — probes and status history", () => {
  it("returns the latest probe and recent history newest first", () => {
    const store = new Store(openDb(":memory:"));
    store.insertProbe(probe({ probedAt: 1000, handshakeMs: 10 }));
    store.insertProbe(probe({ probedAt: 2000, handshakeMs: 20, authRequired: true }));
    store.insertProbe(probe({ probedAt: 3000, handshakeMs: 30 }));
    expect(store.latestProbe("wss://a")?.handshakeMs).toBe(30);
    expect(store.recentProbes("wss://a", 2).map((p) => p.probedAt)).toEqual([3000, 2000]);
    expect(store.recentProbes("wss://a", 10)[1]?.authRequired).toBe(true);
    expect(store.latestProbe("wss://missing")).toBeNull();
  });

  it("round-trips nullable fields without inventing values", () => {
    const store = new Store(openDb(":memory:"));
    store.insertProbe(
      probe({ authRequired: null, paymentRequired: false, minPowDifficulty: null, supportedNips: [1, 11, 66] }),
    );
    const latest = store.latestProbe("wss://a");
    expect(latest?.authRequired).toBeNull();
    expect(latest?.paymentRequired).toBe(false);
    expect(latest?.minPowDifficulty).toBeNull();
    expect(latest?.supportedNips).toEqual([1, 11, 66]);
  });

  it("keeps only the latest status per relay in latestStatuses", () => {
    const store = new Store(openDb(":memory:"));
    store.insertStatus({ relay: "wss://a", evaluatedAt: 1000, status: "DOWN", reasonCode: "dns_error", details: {} });
    store.insertStatus({ relay: "wss://a", evaluatedAt: 2000, status: "OK", reasonCode: "healthy", details: { n: 1 } });
    store.insertStatus({ relay: "wss://b", evaluatedAt: 1500, status: "SILENCIOSO", reasonCode: "no_bitchat_traffic", details: {} });
    const latest = store.latestStatuses();
    expect(latest).toHaveLength(2);
    expect(latest.find((s) => s.relay === "wss://a")?.status).toBe("OK");
    expect(latest.find((s) => s.relay === "wss://b")?.status).toBe("SILENCIOSO");
  });
});

describe("Store — anomalies", () => {
  const record = {
    geohash: "dr5re",
    kind: 20001,
    windowStart: 600,
    events: 60,
    baselineEvents: 10,
    score: 15.811,
    state: "pico",
    reason: "ok",
    detectedAt: 1000,
  };

  it("upserts by (geohash, kind, window) and filters by range and state", () => {
    const store = new Store(openDb(":memory:"));
    store.upsertAnomaly(record);
    store.upsertAnomaly({ ...record, events: 70, state: "no_concluyente", reason: "health:DOWN:wss://a" });
    store.upsertAnomaly({ ...record, geohash: "dr5rf", windowStart: 1200 });

    const all = store.listAnomalies({ from: 0, to: 5000 });
    expect(all).toHaveLength(2);
    expect(all.find((a) => a.geohash === "dr5re")).toMatchObject({
      events: 70,
      state: "no_concluyente",
      reason: "health:DOWN:wss://a",
    });
    expect(store.listAnomalies({ from: 0, to: 5000, state: "pico" })).toHaveLength(1);
    expect(store.listAnomalies({ from: 0, to: 900 })).toHaveLength(1);
  });

  it("deletes by range for detect --reset", () => {
    const store = new Store(openDb(":memory:"));
    store.upsertAnomaly(record);
    store.upsertAnomaly({ ...record, windowStart: 1200 });
    expect(store.deleteAnomalies(0, 900)).toBe(1);
    expect(store.listAnomalies({ from: 0, to: 5000 })).toHaveLength(1);
  });
});

describe("migrations", () => {
  it("are idempotent", () => {
    const db = openDb(":memory:");
    expect(() => migrate(db)).not.toThrow();
    expect(db.pragma("user_version", { simple: true })).toBe(2);
  });
});
