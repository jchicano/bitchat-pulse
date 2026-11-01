import { describe, expect, it } from "vitest";
import { loadConfig, parseThresholds } from "../src/config.js";
import { TEST_CONFIG_PATH, testThresholds } from "./helpers.js";

describe("thresholds config", () => {
  it("loads the example config with every required key", () => {
    const config = loadConfig(TEST_CONFIG_PATH);
    expect(config.thresholds.geohash_max_precision).toBe(5);
    expect(config.thresholds.bucket_minutes).toBe(5);
    expect(config.userAgent).toContain("bitchat-pulse");
    expect(config.configPath).toBe(TEST_CONFIG_PATH);
  });

  it("keeps no thresholds in code: a missing key is an error, not a default", () => {
    expect(() => parseThresholds({})).toThrow(/invalid thresholds/);
    expect(() => parseThresholds({ geohash_max_precision: 5 })).toThrow(/probe_interval_seconds/);
  });

  it("rejects a non-numeric threshold", () => {
    const raw = { ...testThresholds(), eose_timeout_ms: "8000" };
    expect(() => parseThresholds(raw)).toThrow(/eose_timeout_ms/);
  });

  it("enforces the geohash privacy cap range (D-007)", () => {
    expect(() => parseThresholds({ ...testThresholds(), geohash_max_precision: 13 })).toThrow(
      /geohash_max_precision/,
    );
    expect(() => parseThresholds({ ...testThresholds(), geohash_max_precision: 0 })).toThrow(
      /geohash_max_precision/,
    );
  });

  it("validates the coverage ratio", () => {
    expect(() => parseThresholds({ ...testThresholds(), silent_coverage_min_ratio: 2 })).toThrow(
      /silent_coverage_min_ratio/,
    );
  });

  it("validates the detection slot mode", () => {
    expect(() => parseThresholds({ ...testThresholds(), detection_slot_mode: "week" })).toThrow(
      /detection_slot_mode/,
    );
  });

  it("validates the detection EWMA parameters", () => {
    expect(() => parseThresholds({ ...testThresholds(), detection_alpha: 0 })).toThrow(/detection_alpha/);
    expect(() => parseThresholds({ ...testThresholds(), detection_alpha: 2 })).toThrow(/detection_alpha/);
    expect(() => parseThresholds({ ...testThresholds(), detection_sigma_floor: 0 })).toThrow(
      /detection_sigma_floor/,
    );
  });

  it("validates the public export settings", () => {
    expect(() => parseThresholds({ ...testThresholds(), export_dir: 5 })).toThrow(/export_dir/);
    expect(() => parseThresholds({ ...testThresholds(), export_dir: "  " })).toThrow(/export_dir/);
    expect(() => parseThresholds({ ...testThresholds(), export_interval_seconds: 0 })).toThrow(
      /export_interval_seconds/,
    );
    expect(() => parseThresholds({ ...testThresholds(), export_activity_days: -1 })).toThrow(
      /export_activity_days/,
    );
    expect(() => parseThresholds({ ...testThresholds(), export_history_max_segments: 0 })).toThrow(
      /export_history_max_segments/,
    );
  });
});
