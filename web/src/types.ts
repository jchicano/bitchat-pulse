export interface Meta {
  schema_version: string;
  generated_at: string;
  window: { from: string; to: string };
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

export interface Relay {
  relay: string;
  status: 'OK' | 'DEGRADADO' | 'DOWN' | 'INCOMPATIBLE' | 'SILENCIOSO';
  reason: string;
  evaluated_at: string;
  handshake_ms: number | null;
  eose_ms: number | null;
  software: string | null;
  version: string | null;
  events_in_window: number | null;
  coverage_seconds: number | null;
}

export interface StatusHistorySegment {
  from: string;
  to: string;
  status: string;
  reason: string;
}

export interface StatusHistory {
  relay: string;
  segments: StatusHistorySegment[];
}

export interface Status {
  schema_version: string;
  generated_at: string;
  window: { from: string; to: string };
  relays: Relay[];
  history: StatusHistory[];
}

export interface ActivityHour {
  hour_start: string;
  events: number;
}

export interface ActivityDay {
  day_start: string;
  events: number;
}

export interface Cell {
  geohash: string;
  kind: number;
  events_24h: number;
  hours_24h: ActivityHour[];
  events_7d: number;
  days_7d: ActivityDay[];
}

export interface Activity {
  schema_version: string;
  generated_at: string;
  window_24h: { from: string; to: string };
  window_7d: { from: string; to: string };
  k_min_events: number;
  geohash_max_precision: number;
  cells: Cell[];
}

export interface Anomaly {
  geohash: string;
  kind: number;
  window_start: string;
  events: number;
  baseline_events: number;
  score: number;
  reason: string;
}

export interface Anomalies {
  schema_version: string;
  generated_at: string;
  window: { from: string; to: string };
  anomalies: Anomaly[];
}

export interface RelayGeo {
  relay: string;
  lat: number;
  lon: number;
  country?: string;
  city?: string;
  source: string;
  verified: boolean;
}

export interface RelaysGeo {
  schema_version: string;
  generated_at: string;
  relays: RelayGeo[];
}
