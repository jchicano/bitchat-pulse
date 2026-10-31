import type { Thresholds } from "../config.js";
import type { ProbeRecord, Store } from "../store/store.js";
import { computeBaseline } from "./baseline.js";
import { classify, type Classification } from "./classify.js";

/**
 * Build the classifier inputs from the database and evaluate one relay.
 * The classifier itself stays pure; all I/O lives here.
 */
export function evaluateRelay(
  store: Store,
  relay: string,
  probe: ProbeRecord,
  thresholds: Thresholds,
  nowSec: number,
): Classification {
  const bucketSeconds = thresholds.bucket_minutes * 60;
  const silentWindowSeconds = thresholds.silent_after_minutes * 60;
  // Only completed buckets count: the in-flight bucket would under-report flow.
  const windowEnd = Math.floor(nowSec / bucketSeconds) * bucketSeconds;
  const windowStart = windowEnd - silentWindowSeconds;

  const events = store.sumEvents(relay, windowStart, windowEnd);
  const coverage = store.sessionCoverage(relay, windowStart, windowEnd);

  const baselineEnd = windowStart;
  const baselineStart = baselineEnd - thresholds.baseline_window_buckets * bucketSeconds;
  const totals = store.bucketTotals(relay, baselineStart, baselineEnd, bucketSeconds);
  const baseline = computeBaseline(totals, thresholds.baseline_min_buckets);

  const recentProbes = store.recentProbes(relay, thresholds.recent_probe_window);

  return classify({
    probe,
    recentProbes: recentProbes.length > 0 ? recentProbes : [probe],
    flow: {
      eventsInSilentWindow: events,
      silentWindowSeconds,
      coverageSeconds: coverage,
      baselineEventsPerBucket: baseline?.eventsPerBucket ?? null,
      baselineBuckets: baseline?.buckets ?? 0,
    },
    thresholds,
  });
}
