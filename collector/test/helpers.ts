import { resolve } from "node:path";
import { loadConfig, REPO_ROOT, type Thresholds } from "../src/config.js";
import type { ProbeRecord } from "../src/store/store.js";
import type { FlowSnapshot } from "../src/classifier/classify.js";

export const TEST_CONFIG_PATH = resolve(REPO_ROOT, "config", "thresholds.example.json");

export function testThresholds(overrides: Partial<Thresholds> = {}): Thresholds {
  return { ...loadConfig(TEST_CONFIG_PATH).thresholds, ...overrides };
}

export function makeProbe(overrides: Partial<ProbeRecord> = {}): ProbeRecord {
  return {
    relay: "wss://relay.test",
    probedAt: 1_700_000_000,
    nip11HttpStatus: 200,
    software: "strfry",
    version: "1.0",
    supportedNips: [1, 11],
    authRequired: null,
    paymentRequired: null,
    restrictedWrites: null,
    minPowDifficulty: null,
    wsConnected: true,
    handshakeMs: 100,
    eoseMs: 50,
    eoseOk: true,
    eoseTimeout: false,
    closedReason: null,
    noticeText: null,
    errorCode: null,
    ...overrides,
  };
}

export function makeFlow(overrides: Partial<FlowSnapshot> = {}): FlowSnapshot {
  return {
    eventsInSilentWindow: 10,
    silentWindowSeconds: 1800,
    coverageSeconds: 1800,
    baselineEventsPerBucket: null,
    baselineBuckets: 0,
    ...overrides,
  };
}
