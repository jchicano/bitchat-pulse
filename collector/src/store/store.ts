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
}
