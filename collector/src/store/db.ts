import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type Db = Database.Database;

/**
 * Schema v1.
 *
 * Privacy (AGENTS.md, non-negotiable): no message content, no pubkeys, no
 * nicknames, no event ids, no full tags. Only relay endpoints, coarse geohashes
 * (already truncated by the aggregator), counts, timings and status codes.
 * The `notice_text` / `closed_reason` columns hold the *relay server's own*
 * rejection messages, truncated; they never contain event data because the
 * collector never sends events.
 */
const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE activity_buckets (
    relay        TEXT    NOT NULL,
    geohash      TEXT    NOT NULL,
    window_start INTEGER NOT NULL,
    kind         INTEGER NOT NULL,
    event_count  INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (relay, geohash, window_start, kind)
  );
  CREATE INDEX idx_buckets_relay_window ON activity_buckets (relay, window_start);

  CREATE TABLE collector_sessions (
    session_id INTEGER PRIMARY KEY AUTOINCREMENT,
    relay      TEXT    NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at   INTEGER
  );
  CREATE INDEX idx_sessions_relay_time ON collector_sessions (relay, started_at);

  CREATE TABLE relay_probes (
    probe_id             INTEGER PRIMARY KEY AUTOINCREMENT,
    relay                TEXT    NOT NULL,
    probed_at            INTEGER NOT NULL,
    nip11_http_status    INTEGER,
    software             TEXT,
    version              TEXT,
    supported_nips       TEXT,
    auth_required        INTEGER,
    payment_required     INTEGER,
    restricted_writes    INTEGER,
    min_pow_difficulty   INTEGER,
    ws_connected         INTEGER NOT NULL,
    handshake_ms         INTEGER,
    eose_ms              INTEGER,
    eose_ok              INTEGER NOT NULL,
    eose_timeout         INTEGER NOT NULL,
    closed_reason        TEXT,
    notice_text          TEXT,
    error_code           TEXT
  );
  CREATE INDEX idx_probes_relay_time ON relay_probes (relay, probed_at);

  CREATE TABLE relay_status_history (
    history_id   INTEGER PRIMARY KEY AUTOINCREMENT,
    relay        TEXT    NOT NULL,
    evaluated_at INTEGER NOT NULL,
    status       TEXT    NOT NULL,
    reason_code  TEXT    NOT NULL,
    details      TEXT
  );
  CREATE INDEX idx_status_relay_time ON relay_status_history (relay, evaluated_at);
  `,
  `
  CREATE TABLE anomalies (
    anomaly_id      INTEGER PRIMARY KEY AUTOINCREMENT,
    geohash         TEXT    NOT NULL,
    kind            INTEGER NOT NULL,
    window_start    INTEGER NOT NULL,
    events          INTEGER NOT NULL,
    baseline_events REAL    NOT NULL,
    score           REAL    NOT NULL,
    state           TEXT    NOT NULL,
    reason          TEXT    NOT NULL,
    detected_at     INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX idx_anomalies_unique ON anomalies (geohash, kind, window_start);
  CREATE INDEX idx_anomalies_window ON anomalies (window_start);
  `,
];

export function migrate(db: Db): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  for (let version = current; version < MIGRATIONS.length; version += 1) {
    const sql = MIGRATIONS[version];
    if (sql === undefined) continue;
    db.transaction(() => {
      db.exec(sql);
      db.pragma(`user_version = ${version + 1}`);
    })();
  }
}

export function openDb(path: string): Db {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  if (path !== ":memory:") db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  // The daemon runs the collector as a child process, so two connections may
  // write (buckets in the child, probes in the parent). WAL serialises writers;
  // this timeout makes the second writer wait instead of failing with BUSY.
  db.pragma("busy_timeout = 5000");
  migrate(db);
  return db;
}
