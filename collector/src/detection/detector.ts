import type { BaselineEstimate } from "./baseline.js";

export type PeakVerdict = "peak" | "not_peak" | "inconclusive";

export type PeakReason =
  | "peak"
  | "below_threshold"
  | "below_min_events"
  | "no_events"
  | "no_baseline"
  | "no_prior_activity";

export interface PeakThresholds {
  zThreshold: number;
  minAbsoluteEvents: number;
}

export interface PeakAssessment {
  score: number;
  verdict: PeakVerdict;
  reason: PeakReason;
}

/**
 * Pure peak assessment.
 *
 * Order matters:
 * 1. no baseline (cold slot)          -> not a peak, ever
 * 2. zero events                      -> not a peak
 * 3. below the absolute floor         -> not a peak (0 -> 3 messages is noise)
 * 4. baseline mean of zero            -> INCONCLUSIVE (D-011: a jump from zero
 *                                        activity is "no concluyente", not a peak)
 * 5. z-score at/above threshold       -> peak
 */
export function assessPeak(
  events: number,
  baseline: BaselineEstimate,
  thresholds: PeakThresholds,
): PeakAssessment {
  const score = (events - baseline.mean) / baseline.sigma;

  if (!baseline.ready) return { score, verdict: "not_peak", reason: "no_baseline" };
  if (events <= 0) return { score, verdict: "not_peak", reason: "no_events" };
  if (events < thresholds.minAbsoluteEvents) {
    return { score, verdict: "not_peak", reason: "below_min_events" };
  }
  if (baseline.mean <= 0) return { score, verdict: "inconclusive", reason: "no_prior_activity" };
  if (score >= thresholds.zThreshold) return { score, verdict: "peak", reason: "peak" };
  return { score, verdict: "not_peak", reason: "below_threshold" };
}
