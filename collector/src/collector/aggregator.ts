import type { ObservedEvent } from "./events.js";
import type { BucketIncrement } from "../store/store.js";

export interface AggregatorOptions {
  bucketMinutes: number;
  /** D-007: privacy cap. Finer geohashes are truncated to this length. */
  geohashMaxPrecision: number;
  /** Events whose created_at is further in the future than this are discarded. */
  maxFutureSkewSeconds: number;
  now?: () => number;
}

export interface AggregatorStats {
  counted: number;
  skippedNoGeohash: number;
  skippedInvalidGeohash: number;
  skippedFutureSkew: number;
}

/** Normalize + truncate a geohash. Returns null when the value is unusable. */
export function truncateGeohash(raw: string, maxPrecision: number): string | null {
  const clean = raw.trim().toLowerCase();
  if (!/^[0-9a-z]+$/.test(clean)) return null;
  return clean.slice(0, Math.min(maxPrecision, clean.length));
}

export function bucketStart(createdAtSec: number, bucketMinutes: number): number {
  const bucketSeconds = Math.floor(bucketMinutes * 60);
  return Math.floor(createdAtSec / bucketSeconds) * bucketSeconds;
}

/**
 * Accumulates counts per (relay, geohash, 5-minute window, kind) in memory and
 * hands batches to the store. Nothing but counts and truncated geohashes is kept.
 */
export class Aggregator {
  private readonly pending = new Map<string, BucketIncrement>();
  private readonly stats: AggregatorStats = {
    counted: 0,
    skippedNoGeohash: 0,
    skippedInvalidGeohash: 0,
    skippedFutureSkew: 0,
  };

  constructor(private readonly options: AggregatorOptions) {}

  add(relay: string, event: ObservedEvent): boolean {
    if (event.geohash === null) {
      this.stats.skippedNoGeohash += 1;
      return false;
    }
    const geohash = truncateGeohash(event.geohash, this.options.geohashMaxPrecision);
    if (geohash === null) {
      this.stats.skippedInvalidGeohash += 1;
      return false;
    }
    const nowSec = Math.floor((this.options.now ?? Date.now)() / 1000);
    if (event.created_at > nowSec + this.options.maxFutureSkewSeconds) {
      this.stats.skippedFutureSkew += 1;
      return false;
    }
    const windowStart = bucketStart(event.created_at, this.options.bucketMinutes);
    const key = `${relay}|${geohash}|${windowStart}|${event.kind}`;
    const existing = this.pending.get(key);
    if (existing) existing.count += 1;
    else this.pending.set(key, { relay, geohash, windowStart, kind: event.kind, count: 1 });
    this.stats.counted += 1;
    return true;
  }

  /** Returns the buffered increments and clears the buffer. */
  drain(): BucketIncrement[] {
    const rows = [...this.pending.values()];
    this.pending.clear();
    return rows;
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  get counters(): Readonly<AggregatorStats> {
    return this.stats;
  }
}
