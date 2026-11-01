/**
 * Time flags. Accepts relative durations ("24h", "7d", "30m", "90s"),
 * ISO-8601 timestamps and raw epoch seconds.
 */

function secondsFromNow(raw: string, nowSec: number): number | null {
  const match = /^(\d+)([smhd])$/.exec(raw.trim());
  if (!match) return null;
  const amount = Number.parseInt(match[1] ?? "", 10);
  const unit = match[2];
  const factor = unit === "s" ? 1 : unit === "m" ? 60 : unit === "h" ? 3600 : 86400;
  return nowSec - amount * factor;
}

/** Duration ("24h") to seconds. Used by `anomalies --last`. */
export function parseDuration(raw: string): number {
  const match = /^(\d+)([smhd])$/.exec(raw.trim());
  if (!match) throw new Error(`--last expects a duration like 24h or 7d, got ${raw}`);
  const amount = Number.parseInt(match[1] ?? "", 10);
  const unit = match[2];
  return amount * (unit === "s" ? 1 : unit === "m" ? 60 : unit === "h" ? 3600 : 86400);
}

export function parseTimeArg(raw: string, nowSec: number): number {
  const relative = secondsFromNow(raw, nowSec);
  if (relative !== null) return relative;
  if (/^\d+$/.test(raw.trim())) return Number.parseInt(raw.trim(), 10);
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) throw new Error(`cannot parse time: ${raw} (use 24h, 7d, epoch seconds or ISO-8601)`);
  return Math.floor(parsed / 1000);
}

export interface ResolvedRange {
  from: number;
  to: number;
}

export function resolveRange(
  flags: Record<string, string | boolean>,
  defaultDays: number,
  nowSec = Math.floor(Date.now() / 1000),
): ResolvedRange {
  const since = flags.since;
  const until = flags.until;
  const to = typeof until === "string" ? parseTimeArg(until, nowSec) : nowSec;
  const from = typeof since === "string" ? parseTimeArg(since, nowSec) : to - defaultDays * 86400;
  if (from >= to) throw new Error(`empty range: since (${from}) must be before until (${to})`);
  return { from, to };
}

export function iso(sec: number): string {
  return new Date(sec * 1000).toISOString();
}
