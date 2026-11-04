import type { Thresholds } from "../config.js";
import type { CellAggregateRow, StatusHistoryRow, Store } from "../store/store.js";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Public export payloads (phase 3). Nothing here is raw: every field is an
 * aggregate, a relay endpoint or a semaphore state. See docs/DATA_CONTRACT.md.
 *
 * D-007 hard-caps geohash precision at 5. The exporter therefore never emits a
 * finer cell even if the collector is configured with a higher value.
 */
export const MAX_PUBLIC_GEOHASH_PRECISION = 5;
export const SCHEMA_VERSION = "1" as const;

export const EXPORT_FILES = ["meta.json", "status.json", "activity.json", "anomalies.json", "relays.geo.json"] as const;

export interface ExportWindow {
  from: string;
  to: string;
}

export interface RelayStatusExport {
  relay: string;
  status: string;
  reason: string;
  evaluated_at: string;
  handshake_ms: number | null;
  eose_ms: number | null;
  software: string | null;
  version: string | null;
  events_in_window: number | null;
  coverage_seconds: number | null;
}

export interface HistorySegmentExport {
  from: string;
  to: string;
  status: string;
  reason: string;
}

export interface RelayHistoryExport {
  relay: string;
  segments: HistorySegmentExport[];
}

export interface StatusExport {
  schema_version: typeof SCHEMA_VERSION;
  generated_at: string;
  window: ExportWindow;
  relays: RelayStatusExport[];
  history: RelayHistoryExport[];
}

export interface HourSlotExport {
  hour_start: string;
  events: number;
}

export interface DaySlotExport {
  day_start: string;
  events: number;
}

export interface CellExport {
  geohash: string;
  kind: number;
  events_24h: number;
  hours_24h: HourSlotExport[];
  events_7d: number;
  days_7d: DaySlotExport[];
}

export interface ActivityExport {
  schema_version: typeof SCHEMA_VERSION;
  generated_at: string;
  window_24h: ExportWindow;
  window_7d: ExportWindow;
  k_min_events: number;
  geohash_max_precision: number;
  cells: CellExport[];
}

export interface AnomalyExport {
  geohash: string;
  kind: number;
  window_start: string;
  events: number;
  baseline_events: number;
  score: number;
  reason: string;
}

export interface AnomaliesExport {
  schema_version: typeof SCHEMA_VERSION;
  generated_at: string;
  window: ExportWindow;
  anomalies: AnomalyExport[];
}

export interface MetaExport {
  schema_version: typeof SCHEMA_VERSION;
  generated_at: string;
  window: ExportWindow;
  collector_version: string;
  geohash_max_precision: number;
  k_min_events: number;
  counts: {
    relays: number;
    history_relays: number;
    cells: number;
    anomalies: number;
  };
}

export interface RelayGeoExport {
  relay: string;
  lat: number;
  lon: number;
  country?: string;
  city?: string;
  source: string;
  verified: boolean;
}

export interface RelaysGeoExport {
  schema_version: typeof SCHEMA_VERSION;
  generated_at: string;
  relays: RelayGeoExport[];
}

export interface ExportPayloads {
  meta: MetaExport;
  status: StatusExport;
  activity: ActivityExport;
  anomalies: AnomaliesExport;
  relaysGeo?: RelaysGeoExport;
}

export interface BuildExportOptions {
  nowSec: number;
  collectorVersion: string;
}

export function isoUtc(sec: number): string {
  return new Date(sec * 1000).toISOString();
}

export function publicGeohashPrecision(thresholds: Thresholds): number {
  return Math.min(thresholds.geohash_max_precision, MAX_PUBLIC_GEOHASH_PRECISION);
}

function windowFromTo(fromSec: number, toSec: number): ExportWindow {
  return { from: isoUtc(fromSec), to: isoUtc(toSec) };
}

function parseDetails(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function buildStatus(store: Store, thresholds: Thresholds, nowSec: number): StatusExport {
  const fromSec = nowSec - thresholds.export_status_history_hours * 3600;
  const relays: RelayStatusExport[] = store.latestStatuses().map((status) => {
    const probe = store.latestProbe(status.relay);
    const details = parseDetails(status.details);
    return {
      relay: status.relay,
      status: status.status,
      reason: status.reasonCode,
      evaluated_at: isoUtc(status.evaluatedAt),
      handshake_ms: probe?.handshakeMs ?? null,
      eose_ms: probe?.eoseMs ?? null,
      software: probe?.software ?? null,
      version: probe?.version ?? null,
      events_in_window: numberOrNull(details.events_in_window),
      coverage_seconds: numberOrNull(details.coverage_seconds),
    };
  });

  // Probes arrive every few minutes; exporting every raw point would bloat the
  // file. Consecutive observations with the same state collapse into one
  // segment, and the reason is the latest one seen inside the segment.
  const byRelay = new Map<string, HistorySegmentExport[]>();
  for (const row of store.statusHistoryBetween(fromSec, nowSec) as StatusHistoryRow[]) {
    const segments = byRelay.get(row.relay) ?? [];
    const last = segments[segments.length - 1];
    if (last && last.status === row.status) {
      last.to = isoUtc(row.evaluatedAt);
      last.reason = row.reasonCode;
      continue;
    }
    if (last && last.from === isoUtc(row.evaluatedAt)) {
      // Same observation time, newer classification wins (history_id is ordered).
      last.status = row.status;
      last.reason = row.reasonCode;
      continue;
    }
    if (last) last.to = isoUtc(row.evaluatedAt);
    segments.push({
      from: isoUtc(row.evaluatedAt),
      to: isoUtc(row.evaluatedAt),
      status: row.status,
      reason: row.reasonCode,
    });
    byRelay.set(row.relay, segments);
  }

  const history: RelayHistoryExport[] = [...byRelay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([relay, segments]) => ({
      relay,
      segments:
        segments.length > thresholds.export_history_max_segments
          ? segments.slice(-thresholds.export_history_max_segments)
          : segments,
    }));

  return {
    schema_version: SCHEMA_VERSION,
    generated_at: isoUtc(nowSec),
    window: windowFromTo(fromSec, nowSec),
    relays,
    history,
  };
}

interface CellAccumulator {
  geohash: string;
  kind: number;
  slots: Map<number, number>;
}

/**
 * Groups SQL aggregates after truncating the geohash, so two cells that become
 * the same public cell are merged (their counts are summed, never split).
 */
function accumulateSlots(
  rows: readonly CellAggregateRow[],
  precision: number,
  into: Map<string, CellAccumulator>,
): void {
  for (const row of rows) {
    const geohash = row.geohash.slice(0, precision);
    const key = `${geohash}|${row.kind}`;
    let cell = into.get(key);
    if (!cell) {
      cell = { geohash, kind: row.kind, slots: new Map() };
      into.set(key, cell);
    }
    cell.slots.set(row.slotStart, (cell.slots.get(row.slotStart) ?? 0) + row.events);
  }
}

function sumSlots(slots: ReadonlyMap<number, number>): number {
  let total = 0;
  for (const events of slots.values()) total += events;
  return total;
}

function buildActivity(store: Store, thresholds: Thresholds, nowSec: number): ActivityExport {
  const precision = publicGeohashPrecision(thresholds);
  const from24 = nowSec - thresholds.export_activity_hours * 3600;
  const from7d = nowSec - thresholds.export_activity_days * 86400;

  const hourly = new Map<string, CellAccumulator>();
  const daily = new Map<string, CellAccumulator>();
  accumulateSlots(store.aggregateCells(from24, nowSec, 3600), precision, hourly);
  accumulateSlots(store.aggregateCells(from7d, nowSec, 86400), precision, daily);

  const k = thresholds.k_min_events;
  const cells: CellExport[] = [];
  for (const [key, cell] of daily) {
    const hours = hourly.get(key);
    const events7d = sumSlots(cell.slots);
    const events24h = hours ? sumSlots(hours.slots) : 0;
    // A cell is published only if it clears K in *both* windows. A quiet 24h
    // slice is not used to reveal a cell that is otherwise below the threshold.
    if (events7d < k || events24h < k) continue;
    cells.push({
      geohash: cell.geohash,
      kind: cell.kind,
      events_24h: events24h,
      hours_24h: [...(hours?.slots ?? new Map<number, number>())]
        .sort(([a], [b]) => a - b)
        .map(([slotStart, events]) => ({ hour_start: isoUtc(slotStart), events })),
      events_7d: events7d,
      days_7d: [...cell.slots]
        .sort(([a], [b]) => a - b)
        .map(([slotStart, events]) => ({ day_start: isoUtc(slotStart), events })),
    });
  }
  cells.sort((a, b) => a.geohash.localeCompare(b.geohash) || a.kind - b.kind);

  return {
    schema_version: SCHEMA_VERSION,
    generated_at: isoUtc(nowSec),
    window_24h: windowFromTo(from24, nowSec),
    window_7d: windowFromTo(from7d, nowSec),
    k_min_events: k,
    geohash_max_precision: precision,
    cells,
  };
}

function buildAnomalies(store: Store, thresholds: Thresholds, nowSec: number): AnomaliesExport {
  const precision = publicGeohashPrecision(thresholds);
  const fromSec = nowSec - thresholds.export_anomalies_hours * 3600;
  const rows = store.listAnomalies({
    from: fromSec,
    to: nowSec,
    state: "pico",
    limit: 10_000,
  });
  const anomalies: AnomalyExport[] = rows
    // Inconclusive candidates stay internal: they are audit material, not public
    // signals. The state filter above is the primary guard; this keeps the
    // threshold invariant even if the DB is tampered with.
    .filter((row) => row.events >= thresholds.k_min_events)
    .map((row) => ({
      geohash: row.geohash.slice(0, precision),
      kind: row.kind,
      window_start: isoUtc(row.windowStart),
      events: row.events,
      baseline_events: row.baselineEvents,
      score: row.score,
      reason: row.reason,
    }))
    .sort(
      (a, b) =>
        b.window_start.localeCompare(a.window_start) ||
        a.geohash.localeCompare(b.geohash) ||
        a.kind - b.kind,
    );

  return {
    schema_version: SCHEMA_VERSION,
    generated_at: isoUtc(nowSec),
    window: windowFromTo(fromSec, nowSec),
    anomalies,
  };
}

function buildRelaysGeo(nowSec: number): RelaysGeoExport {
  const locationsPath = join(process.cwd(), "relays-locations.json");
  const relays: RelayGeoExport[] = [];
  if (existsSync(locationsPath)) {
    try {
      const raw = readFileSync(locationsPath, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (
            typeof item === "object" &&
            item !== null &&
            typeof item.relay === "string" &&
            typeof item.lat === "number" &&
            typeof item.lon === "number" &&
            Number.isFinite(item.lat) &&
            Number.isFinite(item.lon)
          ) {
            relays.push({
              relay: item.relay,
              lat: item.lat,
              lon: item.lon,
              country: typeof item.country === "string" ? item.country : undefined,
              city: typeof item.city === "string" ? item.city : undefined,
              source: typeof item.source === "string" ? item.source : "unknown",
              verified: item.verified === true,
            });
          }
        }
      }
    } catch {
      // ignore errors, export empty list
    }
  }
  return {
    schema_version: SCHEMA_VERSION,
    generated_at: isoUtc(nowSec),
    relays: relays.sort((a, b) => a.relay.localeCompare(b.relay)),
  };
}

/** Pure-ish builder: reads the store, writes nothing. Tests use it directly. */
export function buildExport(
  store: Store,
  thresholds: Thresholds,
  options: BuildExportOptions,
): ExportPayloads {
  const status = buildStatus(store, thresholds, options.nowSec);
  const activity = buildActivity(store, thresholds, options.nowSec);
  const anomalies = buildAnomalies(store, thresholds, options.nowSec);
  const relaysGeo = buildRelaysGeo(options.nowSec);
  const meta: MetaExport = {
    schema_version: SCHEMA_VERSION,
    generated_at: isoUtc(options.nowSec),
    window: { ...status.window },
    collector_version: options.collectorVersion,
    geohash_max_precision: activity.geohash_max_precision,
    k_min_events: thresholds.k_min_events,
    counts: {
      relays: status.relays.length,
      history_relays: status.history.length,
      cells: activity.cells.length,
      anomalies: anomalies.anomalies.length,
    },
  };
  return { meta, status, activity, anomalies, relaysGeo };
}
