import type { AppConfig } from "../config.js";
import type { ProbeRecord } from "../store/store.js";
import { probeNip11 } from "./nip11.js";
import { probeWs } from "./ws-probe.js";

export interface ProbeRelayOptions {
  fetchImpl?: typeof fetch;
  WebSocketImpl?: Parameters<typeof probeWs>[1]["WebSocketImpl"];
  now?: () => number;
}

/** NIP-11 + WebSocket/EOSE probe for a single relay. Read-only, never publishes. */
export async function probeRelay(
  relay: string,
  config: AppConfig,
  options: ProbeRelayOptions = {},
): Promise<ProbeRecord> {
  const nip11 = await probeNip11(relay, {
    timeoutMs: config.thresholds.nip11_timeout_ms,
    userAgent: config.userAgent,
    fetchImpl: options.fetchImpl,
  });
  const ws = await probeWs(relay, {
    handshakeTimeoutMs: config.thresholds.handshake_timeout_ms,
    eoseTimeoutMs: config.thresholds.eose_timeout_ms,
    userAgent: config.userAgent,
    WebSocketImpl: options.WebSocketImpl,
  });
  return {
    relay,
    probedAt: Math.floor((options.now ?? Date.now)() / 1000),
    nip11HttpStatus: nip11.httpStatus,
    software: nip11.software,
    version: nip11.version,
    supportedNips: nip11.supportedNips,
    authRequired: nip11.authRequired,
    paymentRequired: nip11.paymentRequired,
    restrictedWrites: nip11.restrictedWrites,
    minPowDifficulty: nip11.minPowDifficulty,
    wsConnected: ws.connected,
    handshakeMs: ws.handshakeMs,
    eoseMs: ws.eoseMs,
    eoseOk: ws.eoseOk,
    eoseTimeout: ws.eoseTimeout,
    closedReason: ws.closedReason,
    noticeText: ws.noticeText,
    errorCode: ws.errorCode,
  };
}

export async function sleep(ms: number): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** Bounded-concurrency map that preserves input order. */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      const item = items[index];
      if (item === undefined) continue;
      results[index] = await fn(item, index);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Probe a fleet with limited concurrency and per-relay jitter. The jitter budget
 * scales with the fleet size so a full round stays close to the configured
 * probe interval instead of growing linearly with the number of relays.
 */
export async function probeFleet(
  relays: readonly string[],
  config: AppConfig,
  onResult: (record: ProbeRecord) => void | Promise<void>,
  options: ProbeRelayOptions & { random?: () => number } = {},
): Promise<void> {
  const { thresholds } = config;
  const jitterBudgetMs =
    relays.length > 0
      ? (thresholds.probe_interval_seconds * 1000 * thresholds.probe_jitter_ratio) / relays.length
      : 0;
  const random = options.random ?? Math.random;
  await mapWithConcurrency(relays, thresholds.max_concurrent_probes, async (relay) => {
    await sleep(random() * jitterBudgetMs);
    const record = await probeRelay(relay, config, options);
    await onResult(record);
  });
}
