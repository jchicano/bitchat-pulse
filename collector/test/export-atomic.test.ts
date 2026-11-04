import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeExport, writeJsonAtomic } from "../src/export/atomic.js";
import { buildExport } from "../src/export/payload.js";
import { openDb } from "../src/store/db.js";
import { Store } from "../src/store/store.js";
import { testThresholds } from "./helpers.js";

const NOW = Math.floor(Date.UTC(2026, 0, 5, 13, 0, 0) / 1000);
const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "pulse-export-"));
  dirs.push(dir);
  return dir;
}

function sampleExport() {
  const store = new Store(openDb(":memory:"));
  const payloads = buildExport(store, testThresholds(), { nowSec: NOW, collectorVersion: "0.1.0-test" });
  return payloads;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("writeJsonAtomic", () => {
  it("creates parent directories and writes parseable JSON with a trailing newline", () => {
    const dir = tempDir();
    const file = join(dir, "nested", "meta.json");
    writeJsonAtomic(file, { ok: true });
    const raw = readFileSync(file, "utf8");
    expect(raw.endsWith("\n")).toBe(true);
    expect(JSON.parse(raw)).toEqual({ ok: true });
    expect(readdirSync(join(dir, "nested"))).toEqual(["meta.json"]);
  });

  it("leaves no temporary files when serialisation fails", () => {
    const dir = tempDir();
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(() => writeJsonAtomic(join(dir, "bad.json"), circular)).toThrow();
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("writeExport", () => {
  it("writes exactly the four contract files with no leftovers", () => {
    const dir = tempDir();
    const files = writeExport(dir, sampleExport());

    const names = files.map((f) => f.slice(dir.length + 1)).sort();
    expect(names).toEqual(["activity.json", "anomalies.json", "meta.json", "relays.geo.json", "status.json"]);
    expect(readdirSync(dir).sort()).toEqual(["activity.json", "anomalies.json", "meta.json", "relays.geo.json", "status.json"]);
    for (const file of readdirSync(dir)) {
      expect(() => JSON.parse(readFileSync(join(dir, file), "utf8"))).not.toThrow();
    }
  });

  it("overwrites a previous export atomically", () => {
    const dir = tempDir();
    const payloads = sampleExport();
    writeExport(dir, payloads);
    const before = readFileSync(join(dir, "meta.json"), "utf8");

    const changed = sampleExport();
    changed.meta.counts.anomalies = 99;
    writeExport(dir, changed);

    expect(readFileSync(join(dir, "meta.json"), "utf8")).not.toBe(before);
    expect(JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")).counts.anomalies).toBe(99);
    expect(readdirSync(dir).length).toBeGreaterThanOrEqual(4);
  });
});
