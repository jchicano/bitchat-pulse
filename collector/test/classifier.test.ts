import { describe, expect, it } from "vitest";
import { classify, closedPrefix } from "../src/classifier/classify.js";
import { makeFlow, makeProbe, testThresholds } from "./helpers.js";

const thresholds = testThresholds();

function run(probe = makeProbe(), flow = makeFlow(), recentProbes = [probe]) {
  return classify({ probe, recentProbes, flow, thresholds });
}

describe("closedPrefix", () => {
  it("extracts the NIP-01 machine-readable prefix", () => {
    expect(closedPrefix("auth-required: we need auth")).toBe("auth-required");
    expect(closedPrefix("Blocked: nope")).toBe("blocked");
    expect(closedPrefix(null)).toBeNull();
    expect(closedPrefix("")).toBeNull();
  });
});

describe("classify — one case per state", () => {
  it("OK: healthy probe with traffic and coverage", () => {
    const result = run();
    expect(result.status).toBe("OK");
    expect(result.reasonCode).toBe("healthy");
  });

  it("DOWN: TCP/TLS/WebSocket failure", () => {
    const probe = makeProbe({ wsConnected: false, errorCode: "connection_refused", eoseOk: false });
    const result = run(probe);
    expect(result.status).toBe("DOWN");
    expect(result.reasonCode).toBe("connection_refused");
  });

  it("INCOMPATIBLE: relay requires auth", () => {
    const result = run(makeProbe({ authRequired: true }));
    expect(result.status).toBe("INCOMPATIBLE");
    expect(result.reasonCode).toBe("auth_required");
  });

  it("DEGRADADO: EOSE slower than the configured threshold", () => {
    const result = run(makeProbe({ eoseMs: thresholds.degraded_latency_ms + 1 }));
    expect(result.status).toBe("DEGRADADO");
    expect(result.reasonCode).toBe("eose_latency");
  });

  it("SILENCIOSO: healthy probe, zero Bitchat events, full coverage (D-011)", () => {
    const result = run(makeProbe(), makeFlow({ eventsInSilentWindow: 0, coverageSeconds: 1800 }));
    expect(result.status).toBe("SILENCIOSO");
    expect(result.reasonCode).toBe("no_bitchat_traffic");
  });
});

describe("classify — DOWN variants", () => {
  it.each(["dns_error", "tls_error", "connection_refused", "connection_timeout", "handshake_failed"])(
    "maps %s to DOWN",
    (code) => {
      const result = run(makeProbe({ wsConnected: false, errorCode: code, eoseOk: false }));
      expect(result.status).toBe("DOWN");
      expect(result.reasonCode).toBe(code);
    },
  );

  it("falls back to no_ws_connection for an unknown error code", () => {
    const result = run(makeProbe({ wsConnected: false, errorCode: "weird", eoseOk: false }));
    expect(result.reasonCode).toBe("no_ws_connection");
  });

  it("NIP-11 being unreachable alone is not DOWN", () => {
    const result = run(makeProbe({ nip11HttpStatus: null }));
    expect(result.status).toBe("OK");
  });
});

describe("classify — INCOMPATIBLE variants (D-008)", () => {
  it("payment_required", () => {
    expect(run(makeProbe({ paymentRequired: true })).reasonCode).toBe("payment_required");
  });

  it("PoW above the client target of 8 bits", () => {
    const result = run(makeProbe({ minPowDifficulty: 16 }));
    expect(result.status).toBe("INCOMPATIBLE");
    expect(result.reasonCode).toBe("pow_too_high");
  });

  it("PoW exactly 8 bits is acceptable (edge case)", () => {
    const result = run(makeProbe({ minPowDifficulty: 8 }));
    expect(result.status).toBe("OK");
  });

  it("CLOSED auth-required", () => {
    expect(run(makeProbe({ closedReason: "auth-required: nope" })).reasonCode).toBe("auth_required");
  });

  it("CLOSED payment-required", () => {
    expect(run(makeProbe({ closedReason: "payment-required: pay up" })).reasonCode).toBe("payment_required");
  });

  it("CLOSED blocked: kind rejected", () => {
    const result = run(makeProbe({ closedReason: "blocked: kind 20000 not allowed" }));
    expect(result.status).toBe("INCOMPATIBLE");
    expect(result.reasonCode).toBe("subscription_rejected");
  });

  it("CLOSED restricted", () => {
    expect(run(makeProbe({ closedReason: "restricted: not allowed" })).reasonCode).toBe(
      "subscription_rejected",
    );
  });

  it("a generic CLOSED error: is not treated as incompatible", () => {
    const result = run(makeProbe({ closedReason: "error: something", eoseOk: false }));
    expect(result.status).toBe("DEGRADADO");
  });
});

describe("classify — DEGRADADO variants and edge cases", () => {
  it("EOSE timeout with an open WebSocket is DEGRADADO, not DOWN", () => {
    const result = run(makeProbe({ eoseTimeout: true, eoseOk: false, eoseMs: null }));
    expect(result.status).toBe("DEGRADADO");
    expect(result.reasonCode).toBe("eose_timeout");
  });

  it("WebSocket closed before EOSE", () => {
    const result = run(makeProbe({ eoseOk: false, eoseMs: null }));
    expect(result.status).toBe("DEGRADADO");
    expect(result.reasonCode).toBe("eose_missing");
  });

  it("handshake latency exactly at the threshold is still OK (edge case)", () => {
    expect(run(makeProbe({ handshakeMs: thresholds.degraded_latency_ms })).status).toBe("OK");
  });

  it("handshake latency above the threshold", () => {
    const result = run(makeProbe({ handshakeMs: thresholds.degraded_latency_ms + 1 }));
    expect(result.reasonCode).toBe("handshake_latency");
  });

  it("rate limiting via NOTICE", () => {
    const result = run(makeProbe({ noticeText: "rate-limited: slow down please" }));
    expect(result.status).toBe("DEGRADADO");
    expect(result.reasonCode).toBe("rate_limited");
  });

  it("intermittent failures across recent probes", () => {
    const probe = makeProbe();
    const history = [
      probe,
      makeProbe({ wsConnected: false, errorCode: "connection_timeout", eoseOk: false }),
      makeProbe({ wsConnected: false, errorCode: "connection_timeout", eoseOk: false }),
    ];
    const result = run(probe, makeFlow(), history);
    expect(result.status).toBe("DEGRADADO");
    expect(result.reasonCode).toBe("intermittent_failures");
  });

  it("a single past failure is not enough for intermittent", () => {
    const probe = makeProbe();
    const history = [probe, makeProbe({ wsConnected: false, errorCode: "connection_timeout", eoseOk: false })];
    expect(run(probe, makeFlow(), history).status).toBe("OK");
  });

  it("flow well below a known baseline", () => {
    const result = run(
      makeProbe(),
      makeFlow({ eventsInSilentWindow: 5, baselineEventsPerBucket: 10, baselineBuckets: 12 }),
    );
    expect(result.status).toBe("DEGRADADO");
    expect(result.reasonCode).toBe("flow_below_baseline");
  });

  it("flow rule is skipped without enough baseline history", () => {
    const result = run(
      makeProbe(),
      makeFlow({ eventsInSilentWindow: 1, baselineEventsPerBucket: 100, baselineBuckets: 2 }),
    );
    expect(result.status).toBe("OK");
  });

  it("flow rule is skipped when the baseline itself is negligible", () => {
    const result = run(
      makeProbe(),
      makeFlow({ eventsInSilentWindow: 1, baselineEventsPerBucket: 0.1, baselineBuckets: 12 }),
    );
    expect(result.status).toBe("OK");
  });
});

describe("classify — SILENCIOSO and coverage (D-011)", () => {
  it("zero events with insufficient coverage is not called silence", () => {
    const result = run(makeProbe(), makeFlow({ eventsInSilentWindow: 0, coverageSeconds: 0 }));
    expect(result.status).toBe("OK");
    expect(result.reasonCode).toBe("no_flow_coverage");
  });

  it("coverage just below the required ratio is not silence (edge case)", () => {
    const required = 1800 * thresholds.silent_coverage_min_ratio;
    const result = run(makeProbe(), makeFlow({ eventsInSilentWindow: 0, coverageSeconds: required - 1 }));
    expect(result.reasonCode).toBe("no_flow_coverage");
  });

  it("coverage exactly at the required ratio is silence (edge case)", () => {
    const required = 1800 * thresholds.silent_coverage_min_ratio;
    const result = run(makeProbe(), makeFlow({ eventsInSilentWindow: 0, coverageSeconds: required }));
    expect(result.status).toBe("SILENCIOSO");
  });

  it("a drop to zero from a high baseline stays SILENCIOSO, not flow_below_baseline", () => {
    const result = run(
      makeProbe(),
      makeFlow({ eventsInSilentWindow: 0, baselineEventsPerBucket: 50, baselineBuckets: 12 }),
    );
    expect(result.status).toBe("SILENCIOSO");
  });
});

describe("classify — precedence", () => {
  it("DOWN wins over INCOMPATIBLE", () => {
    const probe = makeProbe({ wsConnected: false, errorCode: "dns_error", authRequired: true, eoseOk: false });
    expect(run(probe).status).toBe("DOWN");
  });

  it("INCOMPATIBLE wins over DEGRADADO", () => {
    const probe = makeProbe({ authRequired: true, eoseTimeout: true, eoseOk: false });
    expect(run(probe).status).toBe("INCOMPATIBLE");
  });

  it("DEGRADADO wins over SILENCIOSO", () => {
    const result = run(makeProbe({ eoseTimeout: true, eoseOk: false }), makeFlow({ eventsInSilentWindow: 0 }));
    expect(result.status).toBe("DEGRADADO");
  });
});
