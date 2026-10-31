/**
 * Bounded in-memory LRU set of event ids, used only to avoid double counting
 * when relays replay events after a reconnect. Ids are never written to disk.
 */
export class DedupeCache {
  private readonly entries = new Map<string, true>();

  constructor(private readonly capacity: number) {
    if (capacity < 1) throw new Error("dedupe capacity must be >= 1");
  }

  /** Returns true for a new id (and records it), false for a duplicate. */
  addIfNew(id: string): boolean {
    if (this.entries.has(id)) {
      this.entries.delete(id);
      this.entries.set(id, true);
      return false;
    }
    this.entries.set(id, true);
    if (this.entries.size > this.capacity) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    return true;
  }

  get size(): number {
    return this.entries.size;
  }
}
