import type { RelayStatus } from "../classifier/classify.js";

export interface ContributorHealth {
  relay: string;
  /** Every status measured inside the window (empty = no probe covered it). */
  statuses: readonly RelayStatus[];
}

export interface GatingResult {
  conclusive: boolean;
  reason: string;
}

/**
 * A peak is only publishable when no relay that contributed events to the cell
 * reported DEGRADADO, DOWN or SILENCIOSO at any point inside the window
 * (prompt: "estuvo ... en la ventana"). A transient failure followed by a
 * recovery still makes the candidate inconclusive.
 *
 * INCOMPATIBLE is deliberately not in the blocking list: a relay that rejects
 * the Bitchat kinds cannot have contributed legitimate events, so if it shows up
 * as a contributor the anomaly is suspicious for another reason (documented in
 * docs/DETECTION.md).
 *
 * A contributor with no probe in the window does not block the peak, but it is
 * surfaced in the reason (`health_unknown:N`) instead of being silently ignored.
 */
const BLOCKING_RANK: Record<string, number> = { DOWN: 0, DEGRADADO: 1, SILENCIOSO: 2 };

function worstBlocking(statuses: readonly RelayStatus[]): string | null {
  let worst: string | null = null;
  for (const status of statuses) {
    const rank = BLOCKING_RANK[status];
    if (rank === undefined) continue;
    if (worst === null || rank < (BLOCKING_RANK[worst] ?? 9)) worst = status;
  }
  return worst;
}

export function evaluateGating(contributors: readonly ContributorHealth[]): GatingResult {
  const blocked = contributors.flatMap((c) => {
    const status = worstBlocking(c.statuses);
    return status === null ? [] : [{ relay: c.relay, status }];
  });
  if (blocked.length > 0) {
    const worst = [...blocked].sort(
      (a, b) => (BLOCKING_RANK[a.status] ?? 9) - (BLOCKING_RANK[b.status] ?? 9) || a.relay.localeCompare(b.relay),
    )[0];
    const extra = blocked.length > 1 ? ` (+${blocked.length - 1})` : "";
    return { conclusive: false, reason: `health:${worst?.status}:${worst?.relay}${extra}` };
  }
  const unknown = contributors.filter((c) => c.statuses.length === 0).length;
  if (unknown > 0) return { conclusive: true, reason: `health_unknown:${unknown}` };
  return { conclusive: true, reason: "ok" };
}
