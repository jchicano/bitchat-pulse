/**
 * Event handling restricted to the fields this project is allowed to see.
 * FACTS.md H-1/H-2: Bitchat geohash channels use kinds 20000 (chat) and 20001
 * (presence/heartbeat) with a `g` tag. Everything else (content, pubkey, sig,
 * other tags) is discarded at parse time and never reaches memory structures
 * that get persisted.
 */

export const BITCHAT_KINDS: readonly number[] = [20000, 20001];

export interface ObservedEvent {
  /** Used only for in-memory deduplication. Never persisted (AGENTS.md). */
  id: string;
  kind: number;
  created_at: number;
  /** Raw `g` tag value; truncated by the aggregator before storage. */
  geohash: string | null;
}

export function isBitchatKind(kind: unknown): kind is number {
  return typeof kind === "number" && BITCHAT_KINDS.includes(kind);
}

/** Extract the first `g` tag value, or null. */
export function extractGeohash(tags: unknown): string | null {
  if (!Array.isArray(tags)) return null;
  for (const tag of tags) {
    if (!Array.isArray(tag) || tag.length < 2) continue;
    if (tag[0] === "g" && typeof tag[1] === "string") return tag[1];
  }
  return null;
}

/** Parse a Nostr EVENT payload keeping only the permitted fields. */
export function parseObservedEvent(payload: unknown): ObservedEvent | null {
  if (typeof payload !== "object" || payload === null) return null;
  const candidate = payload as Record<string, unknown>;
  if (!isBitchatKind(candidate.kind)) return null;
  if (typeof candidate.id !== "string" || candidate.id.length === 0) return null;
  if (typeof candidate.created_at !== "number" || !Number.isFinite(candidate.created_at)) return null;
  return {
    id: candidate.id,
    kind: candidate.kind,
    created_at: Math.floor(candidate.created_at),
    geohash: extractGeohash(candidate.tags),
  };
}
