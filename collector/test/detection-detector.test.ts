import { describe, expect, it } from "vitest";
import { assessPeak } from "../src/detection/detector.js";
import type { BaselineEstimate } from "../src/detection/baseline.js";

const thresholds = { zThreshold: 3, minAbsoluteEvents: 5 };

function baseline(overrides: Partial<BaselineEstimate> = {}): BaselineEstimate {
  return { mean: 10, sigma: 1, observations: 10, ready: true, ...overrides };
}

describe("assessPeak", () => {
  it("never reports a peak from a cold slot", () => {
    const result = assessPeak(500, baseline({ ready: false }), thresholds);
    expect(result.verdict).toBe("not_peak");
    expect(result.reason).toBe("no_baseline");
  });

  it("never reports a peak with zero events", () => {
    const result = assessPeak(0, baseline(), thresholds);
    expect(result.verdict).toBe("not_peak");
    expect(result.reason).toBe("no_events");
  });

  it("rejects jumps below the absolute floor even with a huge z-score", () => {
    const result = assessPeak(3, baseline({ mean: 0.1, sigma: 0.01 }), thresholds);
    expect(result.verdict).toBe("not_peak");
    expect(result.reason).toBe("below_min_events");
  });

  it("marks a jump from zero prior activity as inconclusive (D-011)", () => {
    const result = assessPeak(50, baseline({ mean: 0, sigma: 0.5 }), thresholds);
    expect(result.verdict).toBe("inconclusive");
    expect(result.reason).toBe("no_prior_activity");
  });

  it("reports a real peak above the z threshold", () => {
    const result = assessPeak(15, baseline(), thresholds);
    expect(result.verdict).toBe("peak");
    expect(result.reason).toBe("peak");
    expect(result.score).toBe(5);
  });

  it("treats exactly the threshold as a peak", () => {
    const result = assessPeak(13, baseline(), thresholds);
    expect(result.score).toBe(3);
    expect(result.verdict).toBe("peak");
  });

  it("rejects noise below the threshold", () => {
    const result = assessPeak(12, baseline(), thresholds);
    expect(result.verdict).toBe("not_peak");
    expect(result.reason).toBe("below_threshold");
  });
});
