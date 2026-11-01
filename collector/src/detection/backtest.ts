import type { Thresholds } from "../config.js";
import type { Store } from "../store/store.js";
import { EwmaBaseline, slotKey } from "./baseline.js";
import { assessPeak } from "./detector.js";
import { evaluateGating } from "./gating.js";
import type { DetectionResult } from "./engine.js";

export interface BacktestReport {
  mode: "synthetic" | "real";
  windowSeconds: number;
  windowCount: number;
  cellCount: number;
  injectedPeaks: number;
  truePositives: number;
  falsePositives: number;
  missed: number;
  gated: number;
  inconclusiveAsExpected: number;
  /** Null when the source has no labelled peaks (real traffic). */
  precision: number | null;
  recall: number | null;
  notes: string[];
}

/**
 * Backtest over the data actually stored. Real traffic has no labelled peaks,
 * so this reports what the detector produced plus the data coverage — it does
 * NOT invent precision/recall numbers.
 */
export function buildRealReport(
  store: Store,
  thresholds: Thresholds,
  range: { from: number; to: number },
  result: DetectionResult,
): BacktestReport {
  const data = store.dataStats();
  const windowSeconds = thresholds.bucket_minutes * 60;
  const notes = [
    `stored data: ${data.buckets} bucket rows, ${data.cells} cells, ${data.relays} relays`,
    data.firstWindow === null || data.lastWindow === null
      ? "stored data: no buckets"
      : `stored span: ${new Date(data.firstWindow * 1000).toISOString()} .. ${new Date(data.lastWindow * 1000).toISOString()}`,
    `range: ${new Date(range.from * 1000).toISOString()} .. ${new Date(range.to * 1000).toISOString()}`,
    `thresholds: z=${thresholds.detection_z_threshold} min_events=${thresholds.detection_min_absolute_events} min_obs=${thresholds.detection_min_observations} slot=${thresholds.detection_slot_mode}`,
    `skipped as not_peak: ${JSON.stringify(result.stats.notPeak)}`,
    "real traffic has no labelled peaks: precision/recall are intentionally not reported",
  ];
  return {
    mode: "real",
    windowSeconds,
    windowCount: result.stats.windows,
    cellCount: result.stats.cells,
    injectedPeaks: 0,
    truePositives: result.stats.peaks,
    falsePositives: 0,
    missed: 0,
    gated: result.stats.inconclusive,
    inconclusiveAsExpected: 0,
    precision: null,
    recall: null,
    notes,
  };
}

interface Injection {
  windowIndex: number;
  value: number;
  relayDown?: boolean;
  expect: "pico" | "not_peak" | "no_concluyente";
}

interface SyntheticCell {
  geohash: string;
  kind: number;
  base: (index: number) => number;
  injections: Injection[];
}

function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/**
 * 42 days of 5-minute buckets for five synthetic cells with injected peaks.
 * It exercises the same baseline, detector and gating code as production, with
 * no database.
 *
 * With (day-of-week, hour) slots a 5-minute bucket scheme collects 12
 * observations per slot and week, so min_observations is reached during the
 * first occurrence of an hour: the model warms up in minutes, not weeks, but
 * from very few samples (hence the Poisson sigma floor).
 */
export function runSyntheticBacktest(thresholds: Thresholds): BacktestReport {
  const windowSeconds = thresholds.bucket_minutes * 60;
  const perHour = Math.round(3600 / windowSeconds);
  const perDay = perHour * 24;
  const days = 42;
  const totalWindows = perDay * days;
  const start = Math.floor(Date.UTC(2026, 0, 5) / 1000); // Monday, UTC

  const noise = lcg(20261101);
  const steadyNoise = Array.from({ length: totalWindows }, () => Math.round(8 + (noise() * 4 - 2)));
  const lowNoise = Array.from({ length: totalWindows }, () => Math.round(noise() * 2));

  const at = (day: number, hour: number, minute = 0): number =>
    day * perDay + hour * perHour + Math.round(minute / (windowSeconds / 60));

  const cells: SyntheticCell[] = [
    {
      geohash: "s1",
      kind: 20001,
      base: (i) => steadyNoise[i] ?? 8,
      injections: [{ windowIndex: at(35, 12), value: 60, expect: "pico" }],
    },
    {
      geohash: "s2",
      kind: 20001,
      base: (i) => lowNoise[i] ?? 0,
      // 0 -> 3 is below the absolute floor: must never be a peak.
      injections: [{ windowIndex: at(36, 12), value: 3, expect: "not_peak" }],
    },
    {
      geohash: "s3",
      kind: 20001,
      base: () => 0,
      // Prior activity is zero: D-011 says inconclusive, not a peak.
      injections: [{ windowIndex: at(37, 12), value: 12, expect: "no_concluyente" }],
    },
    {
      geohash: "s4",
      kind: 20001,
      base: (i) => steadyNoise[i] ?? 8,
      // Real peak, but the only contributing relay is degraded in that window.
      injections: [{ windowIndex: at(35, 13), value: 60, relayDown: true, expect: "pico" }],
    },
    {
      geohash: "s5",
      kind: 20001,
      base: (i) => steadyNoise[i] ?? 8,
      // Very first bucket of the cell: nothing to compare against yet.
      injections: [{ windowIndex: 0, value: 60, expect: "not_peak" }],
    },
  ];

  let injectedPeaks = 0;
  let truePositives = 0;
  let falsePositives = 0;
  let missed = 0;
  let gated = 0;
  let inconclusiveAsExpected = 0;

  const baselineOptions = {
    alpha: thresholds.detection_alpha,
    sigmaFloor: thresholds.detection_sigma_floor,
    minObservations: thresholds.detection_min_observations,
  };
  const peakThresholds = {
    zThreshold: thresholds.detection_z_threshold,
    minAbsoluteEvents: thresholds.detection_min_absolute_events,
  };

  for (const cell of cells) {
    const slots = new Map<string, EwmaBaseline>();
    const injections = new Map(cell.injections.map((inj) => [inj.windowIndex, inj]));
    for (let i = 0; i < totalWindows; i += 1) {
      const windowStart = start + i * windowSeconds;
      const injection = injections.get(i);
      const events = injection ? injection.value : cell.base(i);
      const slot = slotKey(cell.geohash, cell.kind, windowStart, thresholds.detection_slot_mode);
      let baseline = slots.get(slot);
      if (!baseline) {
        baseline = new EwmaBaseline(baselineOptions);
        slots.set(slot, baseline);
      }
      const assessment = assessPeak(events, baseline.estimate(), peakThresholds);

      if (injection) {
        let state: "pico" | "no_concluyente" | "not_peak" =
          assessment.verdict === "not_peak" ? "not_peak" : assessment.verdict === "peak" ? "pico" : "no_concluyente";
        if (state === "pico" && injection.relayDown) {
          const gating = evaluateGating([{ relay: "wss://synthetic.test", statuses: ["DEGRADADO"] }]);
          if (!gating.conclusive) state = "no_concluyente";
        }
        if (injection.expect === "pico") {
          injectedPeaks += 1;
          if (state === "pico") truePositives += 1;
          else if (state === "no_concluyente") gated += 1;
          else missed += 1;
        } else if (injection.expect === "no_concluyente") {
          injectedPeaks += 1;
          if (state === "no_concluyente") inconclusiveAsExpected += 1;
          else if (state === "pico") falsePositives += 1;
          else missed += 1;
        } else if (state !== "not_peak") {
          // Suppressed-by-design case that fired anyway: false positive.
          falsePositives += 1;
        }
      } else if (assessment.verdict === "peak") {
        falsePositives += 1;
      }

      baseline.observe(events);
    }
  }

  const reported = truePositives + falsePositives;
  const recallBase = truePositives + gated + missed;
  return {
    mode: "synthetic",
    windowSeconds,
    windowCount: totalWindows,
    cellCount: cells.length,
    injectedPeaks,
    truePositives,
    falsePositives,
    missed,
    gated,
    inconclusiveAsExpected,
    precision: reported === 0 ? null : round(truePositives / reported),
    recall: recallBase === 0 ? null : round(truePositives / recallBase),
    notes: [
      `${days} days x ${totalWindows / days} windows, ${cells.length} synthetic cells, deterministic seed`,
      "s1: real peak over a steady baseline -> expect pico",
      "s2: 0..3 events -> below absolute floor, expect not_peak",
      "s3: jump from zero baseline -> D-011 inconclusive",
      "s4: real peak with a DEGRADADO contributing relay -> gated",
      "s5: very first bucket of a cell -> suppressed (no baseline)",
      "synthetic results do not predict real-world precision: they exercise the rules, not the traffic",
    ],
  };
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
