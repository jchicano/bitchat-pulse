import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Ajv from "ajv";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../src/config.js";
import { buildExport } from "../src/export/payload.js";
import { openDb } from "../src/store/db.js";
import { Store } from "../src/store/store.js";
import { testThresholds } from "./helpers.js";

const NOW = Math.floor(Date.UTC(2026, 0, 5, 13, 0, 0) / 1000);
const FILES = ["meta", "status", "activity", "anomalies", "relays.geo"] as const;

function schema(name: string): object {
  return JSON.parse(readFileSync(resolve(REPO_ROOT, "schemas", `${name}.schema.json`), "utf8")) as object;
}

function sampleExport() {
  const store = new Store(openDb(":memory:"));
  store.insertStatus({
    relay: "wss://relay.example",
    evaluatedAt: NOW - 60,
    status: "OK",
    reasonCode: "healthy",
    details: {},
  });
  store.flushBuckets([
    { relay: "wss://relay.example", geohash: "dr5re", kind: 20001, windowStart: NOW - 3600, count: 5 },
  ]);
  store.upsertAnomaly({
    geohash: "dr5re",
    kind: 20001,
    windowStart: NOW - 1800,
    events: 12,
    baselineEvents: 4,
    score: 4.5,
    state: "pico",
    reason: "ok",
    detectedAt: NOW - 1700,
  });
  return buildExport(store, testThresholds(), { nowSec: NOW, collectorVersion: "0.1.0-test" });
}

const ajv = new Ajv({ allErrors: true, strict: false });
const validators = new Map<string, ReturnType<typeof ajv.compile>>();

function validator(name: string): ReturnType<typeof ajv.compile> {
  let validate = validators.get(name);
  if (!validate) {
    validate = ajv.compile(schema(name));
    validators.set(name, validate);
  }
  return validate;
}

describe("JSON schemas", () => {
  it("validate the payloads produced by the exporter", () => {
    const payloads = sampleExport();
    const byFile: Record<(typeof FILES)[number], unknown> = {
      meta: payloads.meta,
      status: payloads.status,
      activity: payloads.activity,
      anomalies: payloads.anomalies,
      "relays.geo": payloads.relaysGeo,
    };
    for (const name of FILES) {
      const validate = validator(name);
      const ok = validate(byFile[name]);
      expect(validate.errors ?? [], `${name}.json does not match its schema`).toEqual([]);
      expect(ok).toBe(true);
    }
  });

  it("validate the committed examples", () => {
    for (const name of FILES) {
      const payload: unknown = JSON.parse(readFileSync(resolve(REPO_ROOT, "examples", `${name}.json`), "utf8"));
      const validate = validator(name);
      validate(payload);
      expect(validate.errors ?? [], `examples/${name}.json does not match its schema`).toEqual([]);
    }
  });
});
