import { describe, expect, it } from "vitest";
import { EwmaBaseline, slotKey } from "../src/detection/baseline.js";

const options = { alpha: 0.5, sigmaFloor: 0.5, minObservations: 3 };

describe("EwmaBaseline", () => {
  it("is not ready before minObservations and reports the configured sigma floor", () => {
    const baseline = new EwmaBaseline(options);
    expect(baseline.estimate().ready).toBe(false);
    baseline.observe(4);
    baseline.observe(4);
    const estimate = baseline.estimate();
    expect(estimate.ready).toBe(false);
    expect(estimate.observations).toBe(2);
    // Poisson floor: sigma >= sqrt(mean) = sqrt(4)
    expect(estimate.sigma).toBe(2);
  });

  it("updates the mean with the configured alpha", () => {
    const baseline = new EwmaBaseline(options);
    baseline.observe(10);
    baseline.observe(20);
    // 0.5 * 20 + 0.5 * 10 = 15
    expect(baseline.estimate().mean).toBe(15);
  });

  it("updates the variance with the RiskMetrics EWMA form", () => {
    const baseline = new EwmaBaseline(options);
    baseline.observe(10);
    baseline.observe(20);
    // variance = 0.5 * (0 + 0.5 * (20 - 10)^2) = 25 -> sigma = 5
    expect(baseline.estimate().sigma).toBe(5);
  });

  it("with alpha = 1 tracks the last value and never drops below the Poisson floor", () => {
    const baseline = new EwmaBaseline({ ...options, alpha: 1 });
    baseline.observe(3);
    baseline.observe(9);
    baseline.observe(5);
    expect(baseline.estimate().mean).toBe(5);
    expect(baseline.estimate().sigma).toBeCloseTo(Math.sqrt(5), 6);
  });

  it("rejects invalid construction and observations", () => {
    expect(() => new EwmaBaseline({ ...options, alpha: 0 })).toThrow(/alpha/);
    expect(() => new EwmaBaseline({ ...options, alpha: 1.5 })).toThrow(/alpha/);
    expect(() => new EwmaBaseline({ ...options, sigmaFloor: 0 })).toThrow(/sigmaFloor/);
    expect(() => new EwmaBaseline({ ...options, minObservations: 0 })).toThrow(/minObservations/);
    const baseline = new EwmaBaseline(options);
    expect(() => baseline.observe(-1)).toThrow(/invalid observation/);
    expect(() => baseline.observe(Number.NaN)).toThrow(/invalid observation/);
  });
});

describe("slotKey", () => {
  // 2026-01-05 is a Monday; 12:00 UTC.
  const mondayNoon = Math.floor(Date.UTC(2026, 0, 5, 12, 0, 0) / 1000);
  const tuesdayNoon = mondayNoon + 86_400;

  it("splits slots by day of week and hour in dow_hour mode", () => {
    expect(slotKey("dr5re", 20001, mondayNoon, "dow_hour")).toBe("dr5re|20001|d1h12");
    expect(slotKey("dr5re", 20001, tuesdayNoon, "dow_hour")).toBe("dr5re|20001|d2h12");
  });

  it("shares the slot across days in hour mode", () => {
    expect(slotKey("dr5re", 20001, mondayNoon, "hour")).toBe("dr5re|20001|h12");
    expect(slotKey("dr5re", 20001, tuesdayNoon, "hour")).toBe("dr5re|20001|h12");
  });

  it("keeps cells and kinds separate", () => {
    expect(slotKey("dr5re", 20001, mondayNoon, "hour")).not.toBe(slotKey("dr5rf", 20001, mondayNoon, "hour"));
    expect(slotKey("dr5re", 20001, mondayNoon, "hour")).not.toBe(slotKey("dr5re", 20000, mondayNoon, "hour"));
  });
});
