/**
 * Per-slot activity baseline: EWMA of the mean and EWMA of the variance
 * (RiskMetrics form), estimated only from completed buckets.
 *
 * Slot = (geohash, kind, day-of-week, hour) by default, per the phase 2 prompt.
 * Timestamps are UTC: the geohash does not tell us a timezone, so assuming local
 * time per cell would invent information.
 */

export interface BaselineEstimate {
  mean: number;
  sigma: number;
  observations: number;
  /** False while the slot is still cold: never report a peak from it. */
  ready: boolean;
}

export interface BaselineOptions {
  alpha: number;
  sigmaFloor: number;
  minObservations: number;
}

/**
 * The estimated sigma also carries a Poisson floor (sigma >= sqrt(mean)):
 * per-window counts are count data, and an EWMA variance built from a handful
 * of observations systematically underestimates it, which turns ordinary noise
 * into "3 sigma" events. See docs/DETECTION.md and DECISIONS.md (P-025).
 */

export class EwmaBaseline {
  private mean = 0;
  private variance = 0;
  private observations = 0;

  constructor(private readonly options: BaselineOptions) {
    if (options.alpha <= 0 || options.alpha > 1) throw new Error("alpha must be in (0,1]");
    if (options.sigmaFloor <= 0) throw new Error("sigmaFloor must be > 0");
    if (options.minObservations < 1) throw new Error("minObservations must be >= 1");
  }

  observe(value: number): void {
    if (!Number.isFinite(value) || value < 0) throw new Error(`invalid observation: ${value}`);
    if (this.observations === 0) {
      this.mean = value;
      this.variance = 0;
    } else {
      const previousMean = this.mean;
      this.mean = this.options.alpha * value + (1 - this.options.alpha) * previousMean;
      const delta = value - previousMean;
      this.variance = (1 - this.options.alpha) * (this.variance + this.options.alpha * delta * delta);
    }
    this.observations += 1;
  }

  estimate(): BaselineEstimate {
    const poissonFloor = Math.sqrt(Math.max(this.mean, 0));
    return {
      mean: this.mean,
      // Floor avoids dividing by a zero sigma when a slot has been constant.
      sigma: Math.max(Math.sqrt(this.variance), this.options.sigmaFloor, poissonFloor),
      observations: this.observations,
      ready: this.observations >= this.options.minObservations,
    };
  }
}

export type SlotMode = "dow_hour" | "hour";

export function slotKey(geohash: string, kind: number, windowStartSec: number, mode: SlotMode): string {
  const date = new Date(windowStartSec * 1000);
  const hour = date.getUTCHours();
  if (mode === "hour") return `${geohash}|${kind}|h${hour}`;
  const dow = date.getUTCDay();
  return `${geohash}|${kind}|d${dow}h${hour}`;
}
