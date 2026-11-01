import type { Statement } from "better-sqlite3";
import type { Db } from "./db.js";

export interface BucketIncrement {
  relay: string;
  geohash: string;
  windowStart: number;
  kind: number;
  count: number;
}

export interface ProbeRecord {
  relay: string;
  probedAt: number;
  nip11HttpStatus: number | null;
  software: string | null;
  version: string | null;
  supportedNips: number[] | null;
  authRequired: boolean | null;
  paymentRequired: boolean | null;
  restrictedWrites: boolean | null;
  minPowDifficulty: number | null;
  wsConnected: boolean;
  handshakeMs: number | null;
  eoseMs: number | null;
  eoseOk: boolean;
  eoseTimeout: boolean;
  closedReason: string | null;
  noticeText: string | null;
  errorCode: string | null;
}

export interface StatusRecord {
  relay: string;
  evaluatedAt: number;
  status: string;
  reasonCode: string;
  details: Record<string, unknown>;
}

/** One row per (relay, geohash, window, kind): the input of the detector. */
export interface BucketRow {
  relay: string;
  geohash: string;
  kind: number;
  windowStart: number;
  count: number;
}

export interface StatusRow {
  relay: string;
  evaluatedAt: number;
  status: string;
}

/** Status transitions for the public history, ordered by relay then time. */
export interface StatusHistoryRow {
  relay: string;
  evaluatedAt: number;
  status: string;
  reasonCode: string;
}

/** Activity summed across relays, grouped into fixed-length UTC slots. */
export interface CellAggregateRow {
  geohash: string;
  kind: number;
  slotStart: number;
  events: number;
}

export interface AnomalyRecord {
  geohash: string;
  kind: number;
  windowStart: number;
  events: number;
  baselineEvents: number;
  score: number;
  /** "pico" | "no_concluyente" */
  state: string;
  reason: string;
  detectedAt: number;
}

export interface AnomalyFilter {
  from: number;
  to: number;
  state?: string;
  limit?: number;
}

interface ProbeRow {
  probe_id: number;
  relay: string;
  probed_at: number;
  nip11_http_status: number | null;
  software: string | null;
  version: string | null;
  supported_nips: string | null;
  auth_required: number | null;
  payment_required: number | null;
  restricted_writes: number | null;
  min_pow_difficulty: number | null;
  ws_connected: number;
  handshake_ms: number | null;
  eose_ms: number | null;
  eose_ok: number;
  eose_timeout: number;
  closed_reason: string | null;
  notice_text: string | null;
  error_code: string | null;
}

function rowToProbe(row: ProbeRow): ProbeRecord & { probeId: number } {
  let nips: number[] | null = null;
  if (row.supported_nips) {
    try {
      const parsed: unknown = JSON.parse(row.supported_nips);
      if (Array.isArray(parsed)) nips = parsed.filter((n): n is number => typeof n === "number");
    } catch {
      nips = null;
    }
  }
  return {
    probeId: row.probe_id,
    relay: row.relay,
    probedAt: row.probed_at,
    nip11HttpStatus: row.nip11_http_status,
    software: row.software,
    version: row.version,
    supportedNips: nips,
    authRequired: row.auth_required === null ? null : row.auth_required === 1,
    paymentRequired: row.payment_required === null ? null : row.payment_required === 1,
    restrictedWrites: row.restricted_writes === null ? null : row.restricted_writes === 1,
    minPowDifficulty: row.min_pow_difficulty,
    wsConnected: row.ws_connected === 1,
    handshakeMs: row.handshake_ms,
    eoseMs: row.eose_ms,
    eoseOk: row.eose_ok === 1,
    eoseTimeout: row.eose_timeout === 1,
    closedReason: row.closed_reason,
    noticeText: row.notice_text,
    errorCode: row.error_code,
  };
}

/** Data access. Statements are prepared once per open database. */
export class Store {
  private readonly upsertBucket: Statement;
  private readonly insertBucketBatch: (rows: BucketIncrement[]) => void;
  private readonly insertSessionStmt: Statement;
  private readonly closeSessionStmt: Statement;

  constructor(private readonly db: Db) {
    this.upsertBucket = db.prepare(`
      INSERT INTO activity_buckets (relay, geohash, window_start, kind, event_count)
      VALUES (@relay, @geohash, @windowStart, @kind, @count)
      ON CONFLICT (relay, geohash, window_start, kind)
      DO UPDATE SET event_count = event_count + excluded.event_count
    `);
    this.insertBucketBatch = db.transaction((rows: BucketIncrement[]) => {
      for (const row of rows) this.upsertBucket.run(row);
    });
    this.insertSessionStmt = db.prepare(
      `INSERT INTO collector_sessions (relay, started_at, ended_at) VALUES (?, ?, NULL)`,
    );
    this.closeSessionStmt = db.prepare(`UPDATE collector_sessions SET ended_at = ? WHERE session_id = ?`);
  }

  flushBuckets(rows: BucketIncrement[]): void {
    if (rows.length > 0) this.insertBucketBatch(rows);
  }

  sumEvents(relay: string, fromSec: number, toSec: number): number {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(event_count), 0) AS total FROM activity_buckets
         WHERE relay = ? AND window_start >= ? AND window_start < ?`,
      )
      .get(relay, fromSec, toSec) as { total: number };
    return row.total;
  }

  /** Per-bucket totals including empty buckets, ordered by window start. */
  bucketTotals(relay: string, fromSec: number, toSec: number, bucketSeconds: number): number[] {
    const rows = this.db
      .prepare(
        `SELECT window_start AS ws, SUM(event_count) AS total FROM activity_buckets
         WHERE relay = ? AND window_start >= ? AND window_start < ?
         GROUP BY window_start`,
      )
      .all(relay, fromSec, toSec) as { ws: number; total: number }[];
    const byStart = new Map(rows.map((r) => [r.ws, r.total]));
    const out: number[] = [];
    for (let start = fromSec; start < toSec; start += bucketSeconds) {
      out.push(byStart.get(start) ?? 0);
    }
    return out;
  }

  relaysWithBuckets(): string[] {
    const rows = this.db.prepare(`SELECT DISTINCT relay FROM activity_buckets`).all() as { relay: string }[];
    return rows.map((r) => r.relay);
  }

  openSession(relay: string, startedAt: number): number {
    return Number(this.insertSessionStmt.run(relay, startedAt).lastInsertRowid);
  }

  closeSession(sessionId: number, endedAt: number): void {
    this.closeSessionStmt.run(endedAt, sessionId);
  }

  /** Close sessions left open by a previous crashed/killed process. */
  closeOpenSessions(relay: string, endedAt: number): void {
    this.db
      .prepare(`UPDATE collector_sessions SET ended_at = ? WHERE relay = ? AND ended_at IS NULL`)
      .run(endedAt, relay);
  }

  /**
   * Seconds of [fromSec,toSec) covered by collector listening sessions on `relay`.
   * Used to avoid claiming SILENCIOSO when nobody was listening (see DECISIONS.md).
   */
  sessionCoverage(relay: string, fromSec: number, toSec: number): number {
    const rows = this.db
      .prepare(
        `SELECT started_at AS s, ended_at AS e FROM collector_sessions
         WHERE relay = ? AND started_at < ? AND (ended_at IS NULL OR ended_at > ?)`,
      )
      .all(relay, toSec, fromSec) as { s: number; e: number | null }[];
    const intervals = rows
      .map((r) => [Math.max(r.s, fromSec), Math.min(r.e ?? toSec, toSec)] as const)
      .filter(([a, b]) => b > a)
      .sort((a, b) => a[0] - b[0]);
    let covered = 0;
    let cursor = fromSec;
    for (const [start, end] of intervals) {
      if (end <= cursor) continue;
      covered += end - Math.max(start, cursor);
      cursor = end;
    }
    return covered;
  }

  insertProbe(record: ProbeRecord): void {
    this.db
      .prepare(
        `INSERT INTO relay_probes (
          relay, probed_at, nip11_http_status, software, version, supported_nips,
          auth_required, payment_required, restricted_writes, min_pow_difficulty,
          ws_connected, handshake_ms, eose_ms, eose_ok, eose_timeout,
          closed_reason, notice_text, error_code
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.relay,
        record.probedAt,
        record.nip11HttpStatus,
        record.software,
        record.version,
        record.supportedNips ? JSON.stringify(record.supportedNips) : null,
        record.authRequired === null ? null : record.authRequired ? 1 : 0,
        record.paymentRequired === null ? null : record.paymentRequired ? 1 : 0,
        record.restrictedWrites === null ? null : record.restrictedWrites ? 1 : 0,
        record.minPowDifficulty,
        record.wsConnected ? 1 : 0,
        record.handshakeMs,
        record.eoseMs,
        record.eoseOk ? 1 : 0,
        record.eoseTimeout ? 1 : 0,
        record.closedReason,
        record.noticeText,
        record.errorCode,
      );
  }

  latestProbe(relay: string): (ProbeRecord & { probeId: number }) | null {
    const row = this.db
      .prepare(`SELECT * FROM relay_probes WHERE relay = ? ORDER BY probed_at DESC, probe_id DESC LIMIT 1`)
      .get(relay) as ProbeRow | undefined;
    return row ? rowToProbe(row) : null;
  }

  recentProbes(relay: string, limit: number): ProbeRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM relay_probes WHERE relay = ? ORDER BY probed_at DESC, probe_id DESC LIMIT ?`)
      .all(relay, limit) as ProbeRow[];
    return rows.map(rowToProbe);
  }

  insertStatus(record: StatusRecord): void {
    this.db
      .prepare(
        `INSERT INTO relay_status_history (relay, evaluated_at, status, reason_code, details)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(record.relay, record.evaluatedAt, record.status, record.reasonCode, JSON.stringify(record.details));
  }

  /** Latest evaluated status per relay, for the whole fleet. */
  latestStatuses(): { relay: string; evaluatedAt: number; status: string; reasonCode: string; details: string | null }[] {
    return this.db
      .prepare(
        `SELECT h.relay AS relay, h.evaluated_at AS evaluatedAt, h.status AS status,
                h.reason_code AS reasonCode, h.details AS details
         FROM relay_status_history h
         JOIN (SELECT relay, MAX(history_id) AS max_id FROM relay_status_history GROUP BY relay) latest
           ON latest.max_id = h.history_id
         ORDER BY h.relay`,
      )
      .all() as { relay: string; evaluatedAt: number; status: string; reasonCode: string; details: string | null }[];
  }

  /** All bucket rows in [fromSec, toSec), ordered for chronological processing. */
  bucketRows(fromSec: number, toSec: number): BucketRow[] {
    return this.db
      .prepare(
        `SELECT relay AS relay, geohash AS geohash, kind AS kind,
                window_start AS windowStart, event_count AS count
         FROM activity_buckets
         WHERE window_start >= ? AND window_start < ?
         ORDER BY window_start, geohash, kind, relay`,
      )
      .all(fromSec, toSec) as BucketRow[];
  }

  /**
   * Sums activity across relays into UTC slots of `slotSeconds` (3600 for
   * hourly, 86400 for daily). Aggregation happens in SQL so the exporter does
   * not load every raw bucket for a 7-day window into memory.
   */
  aggregateCells(fromSec: number, toSec: number, slotSeconds: number): CellAggregateRow[] {
    if (slotSeconds <= 0) throw new Error("slotSeconds must be > 0");
    return this.db
      .prepare(
        `SELECT geohash AS geohash, kind AS kind,
                CAST(window_start / ? AS INTEGER) * ? AS slotStart,
                SUM(event_count) AS events
         FROM activity_buckets
         WHERE window_start >= ? AND window_start < ?
         GROUP BY geohash, kind, slotStart
         ORDER BY geohash, kind, slotStart`,
      )
      .all(slotSeconds, slotSeconds, fromSec, toSec) as CellAggregateRow[];
  }

  /** Status history in a time range, ordered by relay and observation time. */
  statusHistoryBetween(fromSec: number, toSec: number): StatusHistoryRow[] {
    return this.db
      .prepare(
        `SELECT relay AS relay, evaluated_at AS evaluatedAt, status AS status,
                reason_code AS reasonCode
         FROM relay_status_history
         WHERE evaluated_at >= ? AND evaluated_at <= ?
         ORDER BY relay, evaluated_at, history_id`,
      )
      .all(fromSec, toSec) as StatusHistoryRow[];
  }

  /**
   * Probe outcomes for a subset of relays inside a time range (peak gating).
   * Only candidate windows call this, so the IN list stays small.
   */
  statusesForRelays(relays: readonly string[], fromSec: number, toSec: number): StatusRow[] {
    if (relays.length === 0) return [];
    const placeholders = relays.map(() => "?").join(", ");
    return this.db
      .prepare(
        `SELECT relay AS relay, evaluated_at AS evaluatedAt, status AS status
         FROM relay_status_history
         WHERE relay IN (${placeholders}) AND evaluated_at >= ? AND evaluated_at <= ?
         ORDER BY relay, evaluated_at`,
      )
      .all(...relays, fromSec, toSec) as StatusRow[];
  }

  /** Idempotent write: re-running detection over the same range updates in place. */
  upsertAnomaly(record: AnomalyRecord): void {
    this.db
      .prepare(
        `INSERT INTO anomalies (geohash, kind, window_start, events, baseline_events, score, state, reason, detected_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (geohash, kind, window_start) DO UPDATE SET
           events = excluded.events,
           baseline_events = excluded.baseline_events,
           score = excluded.score,
           state = excluded.state,
           reason = excluded.reason,
           detected_at = excluded.detected_at`,
      )
      .run(
        record.geohash,
        record.kind,
        record.windowStart,
        record.events,
        record.baselineEvents,
        record.score,
        record.state,
        record.reason,
        record.detectedAt,
      );
  }

  /** Deletes candidates in a window range, so `detect --reset` can rebuild them. */
  deleteAnomalies(fromSec: number, toSec: number): number {
    const result = this.db
      .prepare(`DELETE FROM anomalies WHERE window_start >= ? AND window_start < ?`)
      .run(fromSec, toSec);
    return result.changes;
  }

  listAnomalies(filter: AnomalyFilter): AnomalyRecord[] {    const limit = filter.limit ?? 500;
    if (filter.state) {
      return this.db
        .prepare(
          `SELECT geohash, kind, window_start AS windowStart, events, baseline_events AS baselineEvents,
                  score, state, reason, detected_at AS detectedAt
           FROM anomalies
           WHERE window_start >= ? AND window_start < ? AND state = ?
           ORDER BY window_start DESC, score DESC
           LIMIT ?`,
        )
        .all(filter.from, filter.to, filter.state, limit) as AnomalyRecord[];
    }
    return this.db
      .prepare(
        `SELECT geohash, kind, window_start AS windowStart, events, baseline_events AS baselineEvents,
                score, state, reason, detected_at AS detectedAt
         FROM anomalies
         WHERE window_start >= ? AND window_start < ?
         ORDER BY window_start DESC, score DESC
         LIMIT ?`,
      )
      .all(filter.from, filter.to, limit) as AnomalyRecord[];
  }

  /** Most recent probe timestamp across the fleet, for /healthz. */
  lastProbeAt(): number | null {
    const row = this.db.prepare(`SELECT MAX(probed_at) AS at FROM relay_probes`).get() as { at: number | null };
    return row.at;
  }

  /** Most recent bucket window, i.e. the freshest activity observation. */
  lastBucketWindow(): number | null {
    const row = this.db.prepare(`SELECT MAX(window_start) AS at FROM activity_buckets`).get() as {
      at: number | null;
    };
    return row.at;
  }

  /** Listening sessions that are still open (the collector is subscribed). */
  openSessionCount(): number {
    const row = this.db
      .prepare(`SELECT COUNT(*) AS n FROM collector_sessions WHERE ended_at IS NULL`)
      .get() as { n: number };
    return row.n;
  }

  /** Coverage summary, so a backtest can state honestly how much data it had. */
  dataStats(): { buckets: number; cells: number; relays: number; firstWindow: number | null; lastWindow: number | null } {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS buckets,
                COUNT(DISTINCT geohash || '|' || kind) AS cells,
                COUNT(DISTINCT relay) AS relays,
                MIN(window_start) AS firstWindow,
                MAX(window_start) AS lastWindow
         FROM activity_buckets`,
      )
      .get() as { buckets: number; cells: number; relays: number; firstWindow: number | null; lastWindow: number | null };
    return row;
  }
}
