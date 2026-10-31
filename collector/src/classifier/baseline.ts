/** Median of a numeric series; null for an empty series. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  const low = sorted[mid - 1];
  const high = sorted[mid];
  if (low === undefined || high === undefined) return null;
  return (low + high) / 2;
}

export interface Baseline {
  eventsPerBucket: number;
  buckets: number;
}

/**
 * Baseline = median events per bucket over the recent completed buckets.
 * Returns null when there is not enough history, so the classifier can skip the
 * flow rule instead of guessing (thresholds are unmeasured, Q-014).
 */
export function computeBaseline(totals: readonly number[], minBuckets: number): Baseline | null {
  if (totals.length < minBuckets) return null;
  const value = median(totals);
  if (value === null) return null;
  return { eventsPerBucket: value, buckets: totals.length };
}
