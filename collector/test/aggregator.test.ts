import { describe, expect, it } from "vitest";
import { Aggregator, bucketStart, truncateGeohash } from "../src/collector/aggregator.js";
import { DedupeCache } from "../src/collector/dedupe.js";
import { extractGeohash, parseObservedEvent } from "../src/collector/events.js";
import type { ObservedEvent } from "../src/collector/events.js";

function event(overrides: Partial<ObservedEvent> = {}): ObservedEvent {
  return { id: "a".repeat(64), kind: 20000, created_at: 1_700_000_100, geohash: "dr5regw3", ...overrides };
}

describe("truncateGeohash (D-007)", () => {
  it("truncates to the configured precision", () => {
    expect(truncateGeohash("dr5regw3", 5)).toBe("dr5re");
    expect(truncateGeohash("u4pruydqqvj", 5)).toBe("u4pru");
  });

  it("keeps coarser geohashes as they are", () => {
    expect(truncateGeohash("dr", 5)).toBe("dr");
    expect(truncateGeohash("dr5", 5)).toBe("dr5");
  });

  it("normalizes case and whitespace", () => {
    expect(truncateGeohash("  DR5REGW3 ", 5)).toBe("dr5re");
  });

  it("rejects values that are not geohashes", () => {
    expect(truncateGeohash("hello world!", 5)).toBeNull();
    expect(truncateGeohash("", 5)).toBeNull();
  });
});

describe("bucketStart", () => {
  it("floors created_at to the 5-minute window", () => {
    expect(bucketStart(1_700_000_100, 5)).toBe(1_700_000_100 - (1_700_000_100 % 300));
    expect(bucketStart(0, 5)).toBe(0);
    expect(bucketStart(299, 5)).toBe(0);
    expect(bucketStart(300, 5)).toBe(300);
  });
});

describe("Aggregator", () => {
  const options = {
    bucketMinutes: 5,
    geohashMaxPrecision: 5,
    maxFutureSkewSeconds: 300,
    now: () => 1_700_000_200_000,
  };

  it("counts per (relay, geohash, window, kind) and never keeps event ids", () => {
    const agg = new Aggregator(options);
    agg.add("wss://a", event());
    agg.add("wss://a", event({ id: "b".repeat(64) }));
    agg.add("wss://a", event({ id: "c".repeat(64), kind: 20001 }));
    agg.add("wss://b", event({ id: "d".repeat(64) }));
    const rows = agg.drain();
    expect(rows).toHaveLength(3);
    const chat = rows.find((r) => r.relay === "wss://a" && r.kind === 20000);
    expect(chat).toMatchObject({ geohash: "dr5re", count: 2, windowStart: bucketStart(1_700_000_100, 5) });
    expect(rows.find((r) => r.kind === 20001)?.count).toBe(1);
    expect(rows.find((r) => r.relay === "wss://b")?.count).toBe(1);
    expect(JSON.stringify(rows)).not.toContain("a".repeat(64));
    expect(agg.drain()).toHaveLength(0);
  });

  it("skips events without a usable geohash and tracks why", () => {
    const agg = new Aggregator(options);
    expect(agg.add("wss://a", event({ geohash: null }))).toBe(false);
    expect(agg.add("wss://a", event({ geohash: "!!" }))).toBe(false);
    expect(agg.counters.skippedNoGeohash).toBe(1);
    expect(agg.counters.skippedInvalidGeohash).toBe(1);
    expect(agg.drain()).toHaveLength(0);
  });

  it("discards events too far in the future", () => {
    const agg = new Aggregator(options);
    expect(agg.add("wss://a", event({ created_at: 1_700_000_200 + 3600 }))).toBe(false);
    expect(agg.counters.skippedFutureSkew).toBe(1);
  });
});

describe("DedupeCache", () => {
  it("detects duplicates and bounds its size", () => {
    const cache = new DedupeCache(2);
    expect(cache.addIfNew("one")).toBe(true);
    expect(cache.addIfNew("one")).toBe(false);
    expect(cache.addIfNew("two")).toBe(true);
    expect(cache.addIfNew("three")).toBe(true);
    expect(cache.size).toBe(2);
    // "one" was evicted, so it is accepted again instead of growing forever.
    expect(cache.addIfNew("one")).toBe(true);
  });
});

describe("parseObservedEvent (privacy by construction)", () => {
  it("keeps only kind, created_at, id (memory only) and the g tag", () => {
    const parsed = parseObservedEvent({
      id: "f".repeat(64),
      kind: 20000,
      created_at: 1_700_000_000,
      pubkey: "e".repeat(64),
      content: "secret message",
      sig: "d".repeat(128),
      tags: [
        ["n", "nickname"],
        ["g", "dr5regw3"],
      ],
    });
    expect(parsed).toEqual({ id: "f".repeat(64), kind: 20000, created_at: 1_700_000_000, geohash: "dr5regw3" });
    expect(JSON.stringify(parsed)).not.toContain("secret message");
    expect(JSON.stringify(parsed)).not.toContain("nickname");
    expect(JSON.stringify(parsed)).not.toContain("e".repeat(64));
  });

  it("ignores non-Bitchat kinds and malformed payloads", () => {
    expect(parseObservedEvent({ id: "x", kind: 1, created_at: 1 })).toBeNull();
    expect(parseObservedEvent({ kind: 20000, created_at: 1 })).toBeNull();
    expect(parseObservedEvent(null)).toBeNull();
    expect(parseObservedEvent("nope")).toBeNull();
    expect(parseObservedEvent({ id: "x", kind: 20000, created_at: Number.NaN })).toBeNull();
  });

  it("extractGeohash tolerates missing or malformed tags", () => {
    expect(extractGeohash(undefined)).toBeNull();
    expect(extractGeohash([])).toBeNull();
    expect(extractGeohash([["g"]])).toBeNull();
    expect(extractGeohash([["x", "1"], ["g", "dr5"]])).toBe("dr5");
  });
});
