import type { Thresholds } from "../config.js";
import type { RelayStatus } from "../classifier/classify.js";
import type { AnomalyRecord, Store } from "../store/store.js";
import { EwmaBaseline, slotKey } from "./baseline.js";
import { assessPeak } from "./detector.js";
import { evaluateGating, type ContributorHealth } from "./gating.js";

export interface DetectionRange {
  from: number;
  to: number;
}

export interface DetectionCandidate {
  geohash: string;
  kind: number;
  windowStart: number;
  events: number;
  baselineEvents: number;
  score: number;
  state: "pico" | "no_concluyente";
  reason: string;
}

export interface DetectionStats {
  windows: number;
  cells: number;
  assessments: number;
  candidates: number;
  peaks: number;
  inconclusive: number;
  stored: number;
  notPeak: Record<string, number>;
}

export interface DetectionOptions {
  /** Compute and report without writing to the `anomalies` table. */
  dryRun?: boolean;
  /** Injectable clock so tests are deterministic. */
  nowSec?: number;
}

export interface DetectionResult {
  stats: DetectionStats;
  candidates: DetectionCandidate[];
}

interface CellWindow {
  events: number;
  relays: Set<string>;
}

interface CellState {
  geohash: string;
  kind: number;
  byWindow: Map<number, CellWindow>;
  first: number;
  last: number;
  slots: Map<string, EwmaBaseline>;
}

interface PendingCandidate extends DetectionCandidate {
  cellKey: string;
}

/**
 * Replays the stored buckets chronologically and evaluates every covered
 * window. The baseline is rebuilt from scratch on each run: no state table to
 * drift, and re-running over the same range is idempotent (unique key in
 * `anomalies`).
 *
 * A cell contributes one observation per covered window between its first and
 * last appearance, including windows where its count is zero. Windows with no
 * rows at all (collector stopped) are skipped instead of being invented.
 */
export function runDetection(
  store: Store,
  thresholds: Thresholds,
  range: DetectionRange,
  options: DetectionOptions = {},
): DetectionResult {
  const windowSeconds = thresholds.bucket_minutes * 60;
  const rows = store.bucketRows(range.from, range.to);
  const cells = new Map<string, CellState>();
  const windowSet = new Set<number>();

  for (const row of rows) {
    const cellKey = `${row.geohash}|${row.kind}`;
    let cell = cells.get(cellKey);
    if (!cell) {
      cell = {
        geohash: row.geohash,
        kind: row.kind,
        byWindow: new Map(),
        first: row.windowStart,
        last: row.windowStart,
        slots: new Map(),
      };
      cells.set(cellKey, cell);
    }
    let cw = cell.byWindow.get(row.windowStart);
    if (!cw) {
      cw = { events: 0, relays: new Set() };
      cell.byWindow.set(row.windowStart, cw);
    }
    cw.events += row.count;
    cw.relays.add(row.relay);
    if (row.windowStart < cell.first) cell.first = row.windowStart;
    if (row.windowStart > cell.last) cell.last = row.windowStart;
    windowSet.add(row.windowStart);
  }

  const windows = [...windowSet].sort((a, b) => a - b);
  const windowIndex = new Map(windows.map((w, i) => [w, i]));
  const starts: string[][] = Array.from({ length: windows.length }, () => []);
  const ends: string[][] = Array.from({ length: windows.length + 1 }, () => []);
  for (const [cellKey, cell] of cells) {
    const startIndex = windowIndex.get(cell.first);
    const endIndex = windowIndex.get(cell.last);
    if (startIndex === undefined || endIndex === undefined) continue;
    starts[startIndex]?.push(cellKey);
    ends[endIndex + 1]?.push(cellKey);
  }

  const baselineOptions = {
    alpha: thresholds.detection_alpha,
    sigmaFloor: thresholds.detection_sigma_floor,
    minObservations: thresholds.detection_min_observations,
  };
  const peakThresholds = {
    zThreshold: thresholds.detection_z_threshold,
    minAbsoluteEvents: thresholds.detection_min_absolute_events,
  };

  const active = new Set<string>();
  const pending: PendingCandidate[] = [];
  const stats: DetectionStats = {
    windows: windows.length,
    cells: cells.size,
    assessments: 0,
    candidates: 0,
    peaks: 0,
    inconclusive: 0,
    stored: 0,
    notPeak: {},
  };

  for (let i = 0; i < windows.length; i += 1) {
    const windowStart = windows[i];
    if (windowStart === undefined) continue;
    for (const key of starts[i] ?? []) active.add(key);
    for (const key of ends[i] ?? []) active.delete(key);

    for (const cellKey of active) {
      const cell = cells.get(cellKey);
      if (!cell) continue;
      const cellWindow = cell.byWindow.get(windowStart);
      const events = cellWindow?.events ?? 0;
      const slot = slotKey(cell.geohash, cell.kind, windowStart, thresholds.detection_slot_mode);
      let baseline = cell.slots.get(slot);
      if (!baseline) {
        baseline = new EwmaBaseline(baselineOptions);
        cell.slots.set(slot, baseline);
      }
      const estimate = baseline.estimate();
      const assessment = assessPeak(events, estimate, peakThresholds);
      stats.assessments += 1;

      if (assessment.verdict === "not_peak") {
        stats.notPeak[assessment.reason] = (stats.notPeak[assessment.reason] ?? 0) + 1;
      } else if (events > 0) {
        pending.push({
          cellKey,
          geohash: cell.geohash,
          kind: cell.kind,
          windowStart,
          events,
          baselineEvents: round(estimate.mean, 3),
          score: round(assessment.score, 3),
          state: assessment.verdict === "peak" ? "pico" : "no_concluyente",
          reason: assessment.reason,
        });
      }

      // Observe only after evaluating: the window must not see its own value.
      baseline.observe(events);
    }
  }

  const byWindow = new Map<number, PendingCandidate[]>();
  for (const candidate of pending) {
    const list = byWindow.get(candidate.windowStart);
    if (list) list.push(candidate);
    else byWindow.set(candidate.windowStart, [candidate]);
  }

  const detectedAt = options.nowSec ?? Math.floor(Date.now() / 1000);
  const tolerance = thresholds.detection_health_tolerance_seconds;
  const candidates: DetectionCandidate[] = [];
  stats.candidates = pending.length;

  for (const [windowStart, list] of [...byWindow.entries()].sort((a, b) => a[0] - b[0])) {
    if (list.some((c) => c.state === "pico")) {
      const relaySet = new Set<string>();
      for (const candidate of list) {
        const cell = cells.get(candidate.cellKey);
        for (const relay of cell?.byWindow.get(windowStart)?.relays ?? []) relaySet.add(relay);
      }
      const relays = [...relaySet].sort();
      const statusRows = store.statusesForRelays(
        relays,
        windowStart - tolerance,
        windowStart + windowSeconds + tolerance,
      );
      const statusesByRelay = new Map<string, RelayStatus[]>();
      for (const row of statusRows) {
        const list = statusesByRelay.get(row.relay);
        if (list) list.push(row.status as RelayStatus);
        else statusesByRelay.set(row.relay, [row.status as RelayStatus]);
      }

      for (const candidate of list) {
        if (candidate.state !== "pico") continue;
        const cell = cells.get(candidate.cellKey);
        const contributors: ContributorHealth[] = [...(cell?.byWindow.get(windowStart)?.relays ?? [])]
          .sort()
          .map((relay) => ({ relay, statuses: statusesByRelay.get(relay) ?? [] }));
        const gating = evaluateGating(contributors);
        if (!gating.conclusive) {
          candidate.state = "no_concluyente";
        }
        candidate.reason = gating.reason;
      }
    }

    for (const candidate of list) {
      if (candidate.state === "pico") stats.peaks += 1;
      else stats.inconclusive += 1;

      if (!options.dryRun) {
        const record: AnomalyRecord = {
          geohash: candidate.geohash,
          kind: candidate.kind,
          windowStart: candidate.windowStart,
          events: candidate.events,
          baselineEvents: candidate.baselineEvents,
          score: candidate.score,
          state: candidate.state,
          reason: candidate.reason,
          detectedAt,
        };
        store.upsertAnomaly(record);
        stats.stored += 1;
      }
      candidates.push({
        geohash: candidate.geohash,
        kind: candidate.kind,
        windowStart: candidate.windowStart,
        events: candidate.events,
        baselineEvents: candidate.baselineEvents,
        score: candidate.score,
        state: candidate.state,
        reason: candidate.reason,
      });
    }
  }

  return { stats, candidates };
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
