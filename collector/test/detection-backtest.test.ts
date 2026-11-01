import { describe, expect, it } from "vitest";
import { buildRealReport, runSyntheticBacktest } from "../src/detection/backtest.js";
import { runDetection } from "../src/detection/engine.js";
import { openDb } from "../src/store/db.js";
import { Store } from "../src/store/store.js";
import { testThresholds } from "./helpers.js";

describe("synthetic backtest", () => {
  const report = runSyntheticBacktest(testThresholds());

  it("is deterministic", () => {
    expect(runSyntheticBacktest(testThresholds())).toEqual(report);
  });

  it("publishes the real peak over a steady baseline", () => {
    expect(report.truePositives).toBe(1);
    expect(report.precision).toBe(1);
  });

  it("gates the real peak whose contributing relay was degraded", () => {
    expect(report.gated).toBe(1);
    // recall counts published peaks only: 1 hit, 1 gated, 0 missed
    expect(report.recall).toBe(0.5);
  });

  it("treats the jump from zero as inconclusive and never as a peak", () => {
    expect(report.inconclusiveAsExpected).toBe(1);
  });

  it("suppresses cold-start and sub-floor injections without false positives", () => {
    expect(report.missed).toBe(0);
    expect(report.falsePositives).toBe(0);
  });

  it("runs 42 days of 5-minute windows", () => {
    expect(report.windowCount).toBe(42 * 288);
    expect(report.windowSeconds).toBe(300);
  });
});

describe("real backtest report", () => {
  it("reports coverage and refuses to invent precision/recall", () => {
    const store = new Store(openDb(":memory:"));
    const range = { from: 0, to: 1000 };
    const result = runDetection(store, testThresholds(), range);
    const report = buildRealReport(store, testThresholds(), range, result);

    expect(report.mode).toBe("real");
    expect(report.precision).toBeNull();
    expect(report.recall).toBeNull();
    expect(report.notes.some((n) => n.includes("no buckets"))).toBe(true);
    expect(report.notes.some((n) => n.includes("no labelled peaks"))).toBe(true);
  });
});
