import { describe, expect, it } from "vitest";
import { openDb, type Db } from "../src/store/db.js";
import { Store } from "../src/store/store.js";
import { Aggregator } from "../src/collector/aggregator.js";
import { parseObservedEvent } from "../src/collector/events.js";
import { makeProbe } from "./helpers.js";

/**
 * Non-negotiable (AGENTS.md, phase 1 prompt): never persist message content,
 * pubkeys, nicknames or event ids. These tests fail if a migration adds such a
 * column, and if a full collect->aggregate->probe cycle leaks any of those values.
 *
 * `closed_reason` / `notice_text` hold the relay server's own short rejection
 * messages, which is exactly what the phase 1 prompt asks the prober to record.
 * They cannot carry event data because the collector never publishes events.
 */
const FORBIDDEN_COLUMNS = new Set([
  "id",
  "content",
  "pubkey",
  "public_key",
  "pub_key",
  "sig",
  "signature",
  "nick",
  "nickname",
  "author",
  "event_id",
  "eventid",
  "message",
  "msg",
  "payload",
  "tags",
  "nsec",
  "npub",
  "secret",
]);

function tableNames(db: Db): string[] {
  const rows = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
    .all() as { name: string }[];
  return rows.map((r) => r.name);
}

describe("privacy — schema", () => {
  it("no table has a column for content, pubkeys, nicknames or event ids", () => {
    const db = openDb(":memory:");
    const tables = tableNames(db);
    expect(tables).toEqual(
      expect.arrayContaining(["activity_buckets", "relay_probes", "relay_status_history", "anomalies"]),
    );
    for (const table of tables) {
      const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
      for (const column of columns) {
        expect(FORBIDDEN_COLUMNS.has(column.name.toLowerCase()), `${table}.${column.name}`).toBe(false);
      }
    }
  });

  it("activity_buckets keys are exactly relay + geohash + window + kind + count", () => {
    const db = openDb(":memory:");
    const columns = (db.prepare(`PRAGMA table_info(activity_buckets)`).all() as { name: string }[]).map(
      (c) => c.name,
    );
    expect(columns.sort()).toEqual(["event_count", "geohash", "kind", "relay", "window_start"]);
  });
});

describe("privacy — end to end with a hostile event", () => {
  it("no private value survives a full collect/aggregate/probe cycle", () => {
    const db = openDb(":memory:");
    const store = new Store(db);
    const secret = {
      id: "a".repeat(64),
      pubkey: "b".repeat(64),
      content: "meet me at the usual place",
      nickname: "satoshi",
      sig: "c".repeat(128),
    };
    const event = parseObservedEvent({
      id: secret.id,
      kind: 20000,
      created_at: 1_700_000_100,
      pubkey: secret.pubkey,
      content: secret.content,
      sig: secret.sig,
      tags: [
        ["n", secret.nickname],
        ["g", "dr5regw3xyz"],
      ],
    });
    expect(event).not.toBeNull();

    const aggregator = new Aggregator({
      bucketMinutes: 5,
      geohashMaxPrecision: 5,
      maxFutureSkewSeconds: 300,
      now: () => 1_700_000_200_000,
    });
    aggregator.add("wss://relay.test", event!);
    store.flushBuckets(aggregator.drain());
    store.insertProbe(makeProbe({ relay: "wss://relay.test", noticeText: "rate-limited: slow down" }));
    store.insertStatus({
      relay: "wss://relay.test",
      evaluatedAt: 1_700_000_200,
      status: "OK",
      reasonCode: "healthy",
      details: { events_in_window: 1 },
    });

    const dumped: string[] = [];
    for (const table of tableNames(db)) {
      for (const row of db.prepare(`SELECT * FROM ${table}`).all()) dumped.push(JSON.stringify(row));
    }
    const everything = dumped.join("\n");
    expect(everything.length).toBeGreaterThan(0);
    expect(everything).not.toContain(secret.id);
    expect(everything).not.toContain(secret.pubkey);
    expect(everything).not.toContain(secret.content);
    expect(everything).not.toContain(secret.nickname);
    expect(everything).not.toContain(secret.sig);

    // The stored geohash is truncated to the privacy cap (D-007).
    const bucket = db.prepare(`SELECT geohash FROM activity_buckets`).get() as { geohash: string };
    expect(bucket.geohash).toBe("dr5re");
    expect(bucket.geohash.length).toBeLessThanOrEqual(5);
  });
});
