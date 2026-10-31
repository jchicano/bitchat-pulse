import type { Thresholds } from "../config.js";
import type { ProbeRecord } from "../store/store.js";

export type RelayStatus = "OK" | "DEGRADADO" | "DOWN" | "INCOMPATIBLE" | "SILENCIOSO";

export type ReasonCode =
  // DOWN
  | "dns_error"
  | "tls_error"
  | "connection_refused"
  | "connection_timeout"
  | "handshake_failed"
  | "protocol_error"
  | "no_ws_connection"
  // INCOMPATIBLE (D-008)
  | "auth_required"
  | "payment_required"
  | "pow_too_high"
  | "subscription_rejected"
  // DEGRADADO
  | "eose_timeout"
  | "eose_missing"
  | "rate_limited"
  | "handshake_latency"
  | "eose_latency"
  | "intermittent_failures"
  | "flow_below_baseline"
  // SILENCIOSO (D-011)
  | "no_bitchat_traffic"
  // OK
  | "healthy"
  | "no_flow_coverage";

export interface FlowSnapshot {
  /** Bitchat events counted for this relay inside the silent window. */
  eventsInSilentWindow: number;
  silentWindowSeconds: number;
  /** Seconds of that window during which the collector was actually listening. */
  coverageSeconds: number;
  /** Median events per bucket over the baseline window, null when not measurable. */
  baselineEventsPerBucket: number | null;
  baselineBuckets: number;
}

export interface ClassifyInput {
  probe: ProbeRecord;
  /** Newest first, including `probe`. Used only for intermittency. */
  recentProbes: ProbeRecord[];
  flow: FlowSnapshot;
  thresholds: Thresholds;
}

export interface Classification {
  status: RelayStatus;
  reasonCode: ReasonCode;
  /** Numeric/coded context only. Never event data. */
  details: Record<string, unknown>;
}

const DOWN_CODES = new Set<ReasonCode>([
  "dns_error",
  "tls_error",
  "connection_refused",
  "connection_timeout",
  "handshake_failed",
  "protocol_error",
]);

export function closedPrefix(reason: string | null): string | null {
  if (!reason) return null;
  const idx = reason.indexOf(":");
  const prefix = (idx >= 0 ? reason.slice(0, idx) : reason).trim().toLowerCase();
  return prefix.length > 0 ? prefix : null;
}

const RATE_LIMIT_PATTERN = /rate[- ]?limit|too many|slow down|throttl|flood/i;

export function isRateLimited(probe: ProbeRecord): boolean {
  if (closedPrefix(probe.closedReason) === "rate-limited") return true;
  if (probe.noticeText && RATE_LIMIT_PATTERN.test(probe.noticeText)) return true;
  return Boolean(probe.closedReason && RATE_LIMIT_PATTERN.test(probe.closedReason));
}

/**
 * Pure classifier: (probe + recent flow + baseline) -> semaphore state.
 *
 * Precedence (first match wins):
 *   DOWN > INCOMPATIBLE > DEGRADADO > SILENCIOSO > OK
 *
 * Notes:
 * - EOSE timeout with an established WebSocket is DEGRADADO, not DOWN: the relay
 *   accepted the connection but is slow to answer. DOWN is reserved for
 *   connection failures (TCP/TLS/WS/handshake timeout).
 * - A NIP-11 fetch failure alone never marks a relay DOWN; NIP-11 is optional.
 * - Exactly zero observed events maps to SILENCIOSO (D-011), never to
 *   "flow below baseline": a drop to zero is inconclusive, not a failure.
 * - SILENCIOSO requires listening coverage, otherwise a relay would look silent
 *   simply because the collector was not running.
 */
export function classify(input: ClassifyInput): Classification {
  const { probe, thresholds: t, flow } = input;
  const details: Record<string, unknown> = {
    handshake_ms: probe.handshakeMs,
    eose_ms: probe.eoseMs,
    events_in_window: flow.eventsInSilentWindow,
    coverage_seconds: Math.round(flow.coverageSeconds),
    baseline_events_per_bucket: flow.baselineEventsPerBucket,
  };

  // 1. DOWN — the relay could not be reached at all.
  if (!probe.wsConnected) {
    const code = probe.errorCode as ReasonCode | null;
    const reasonCode: ReasonCode = code && DOWN_CODES.has(code) ? code : "no_ws_connection";
    return { status: "DOWN", reasonCode, details };
  }

  // 2. INCOMPATIBLE — reachable, but unusable for Bitchat geohash channels (D-008).
  const prefix = closedPrefix(probe.closedReason);
  if (probe.authRequired === true || prefix === "auth-required") {
    return { status: "INCOMPATIBLE", reasonCode: "auth_required", details };
  }
  if (probe.paymentRequired === true || prefix === "payment-required") {
    return { status: "INCOMPATIBLE", reasonCode: "payment_required", details };
  }
  if (
    (typeof probe.minPowDifficulty === "number" && probe.minPowDifficulty > t.max_pow_difficulty) ||
    prefix === "pow"
  ) {
    return {
      status: "INCOMPATIBLE",
      reasonCode: "pow_too_high",
      details: { ...details, min_pow_difficulty: probe.minPowDifficulty, max_allowed: t.max_pow_difficulty },
    };
  }
  if (prefix && ["blocked", "restricted", "invalid", "unsupported", "not-supported"].includes(prefix)) {
    return { status: "INCOMPATIBLE", reasonCode: "subscription_rejected", details: { ...details, closed_prefix: prefix } };
  }

  // 3. DEGRADADO — works, but slowly, intermittently or below its own baseline.
  if (probe.eoseTimeout) return { status: "DEGRADADO", reasonCode: "eose_timeout", details };
  if (!probe.eoseOk) {
    return { status: "DEGRADADO", reasonCode: "eose_missing", details: { ...details, closed_reason: probe.closedReason } };
  }
  if (isRateLimited(probe)) return { status: "DEGRADADO", reasonCode: "rate_limited", details };
  if (probe.handshakeMs !== null && probe.handshakeMs > t.degraded_latency_ms) {
    return { status: "DEGRADADO", reasonCode: "handshake_latency", details };
  }
  if (probe.eoseMs !== null && probe.eoseMs > t.degraded_latency_ms) {
    return { status: "DEGRADADO", reasonCode: "eose_latency", details };
  }
  const window = input.recentProbes.slice(0, t.recent_probe_window);
  const failures = window.filter((p) => !p.wsConnected).length;
  if (failures >= t.recent_disconnect_threshold) {
    return {
      status: "DEGRADADO",
      reasonCode: "intermittent_failures",
      details: { ...details, failed_probes: failures, probes_considered: window.length },
    };
  }
  if (flow.baselineEventsPerBucket !== null && flow.baselineBuckets >= t.baseline_min_buckets) {
    const bucketsInWindow = flow.silentWindowSeconds / (t.bucket_minutes * 60);
    const expected = flow.baselineEventsPerBucket * bucketsInWindow;
    if (
      expected >= t.flow_baseline_min_events &&
      flow.eventsInSilentWindow > 0 &&
      flow.eventsInSilentWindow < expected * t.degraded_flow_ratio_of_baseline
    ) {
      return {
        status: "DEGRADADO",
        reasonCode: "flow_below_baseline",
        details: { ...details, expected_events: Math.round(expected * 100) / 100 },
      };
    }
  }

  // 4. SILENCIOSO — healthy probe, no Bitchat traffic while we were listening (D-011).
  if (flow.eventsInSilentWindow === 0) {
    const required = flow.silentWindowSeconds * t.silent_coverage_min_ratio;
    if (flow.coverageSeconds >= required) {
      return { status: "SILENCIOSO", reasonCode: "no_bitchat_traffic", details };
    }
    return { status: "OK", reasonCode: "no_flow_coverage", details };
  }

  // 5. OK
  return { status: "OK", reasonCode: "healthy", details };
}
