import { describe, expect, it } from "vitest";
import { computeBaseline, median } from "../src/classifier/baseline.js";

describe("median", () => {
  it("handles odd and even series", () => {
    expect(median([1, 2, 3])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([5])).toBe(5);
  });

  it("does not mutate the input and handles empty series", () => {
    const input = [3, 1, 2];
    expect(median(input)).toBe(2);
    expect(input).toEqual([3, 1, 2]);
    expect(median([])).toBeNull();
  });
});

describe("computeBaseline", () => {
  it("returns null below the minimum bucket count", () => {
    expect(computeBaseline([1, 2, 3], 6)).toBeNull();
  });

  it("uses the median so a single spike does not move the baseline", () => {
    const baseline = computeBaseline([10, 10, 10, 10, 10, 500], 6);
    expect(baseline?.eventsPerBucket).toBe(10);
    expect(baseline?.buckets).toBe(6);
  });
});
