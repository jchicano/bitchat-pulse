import { describe, expect, it } from "vitest";
import { parseDuration, parseTimeArg, resolveRange } from "../src/cli/time.js";

const NOW = 1_800_000_000;

describe("parseDuration", () => {
  it("parses s/m/h/d suffixes", () => {
    expect(parseDuration("90s")).toBe(90);
    expect(parseDuration("30m")).toBe(1800);
    expect(parseDuration("24h")).toBe(86_400);
    expect(parseDuration("7d")).toBe(604_800);
  });

  it("rejects anything else", () => {
    expect(() => parseDuration("1w")).toThrow(/--last/);
    expect(() => parseDuration("24")).toThrow(/--last/);
  });
});

describe("parseTimeArg", () => {
  it("subtracts relative durations from now", () => {
    expect(parseTimeArg("24h", NOW)).toBe(NOW - 86_400);
    expect(parseTimeArg("7d", NOW)).toBe(NOW - 604_800);
  });

  it("accepts epoch seconds and ISO timestamps", () => {
    expect(parseTimeArg("1700000000", NOW)).toBe(1_700_000_000);
    expect(parseTimeArg("2026-01-05T12:00:00Z", NOW)).toBe(Date.UTC(2026, 0, 5, 12) / 1000);
  });

  it("rejects unparseable input", () => {
    expect(() => parseTimeArg("yesterday", NOW)).toThrow(/cannot parse time/);
  });
});

describe("resolveRange", () => {
  it("defaults to the last N days", () => {
    expect(resolveRange({}, 14, NOW)).toEqual({ from: NOW - 14 * 86_400, to: NOW });
  });

  it("honours --since and --until", () => {
    expect(resolveRange({ since: "7d", until: "24h" }, 14, NOW)).toEqual({
      from: NOW - 7 * 86_400,
      to: NOW - 86_400,
    });
  });

  it("rejects an empty range", () => {
    expect(() => resolveRange({ since: "24h", until: "7d" }, 14, NOW)).toThrow(/empty range/);
  });
});
