import { loadRelays, normalizeRelayUrl, type RelayEntry } from "../relays.js";
import { intFlag, stringFlag } from "./args.js";

/**
 * Relay selection shared by `collect` and `probe`.
 * `--relay a,b` restricts to explicit relays; `--limit N` takes the first N of
 * the D-009 list (upstream CSV order + extras); default is the whole list.
 */
export function selectRelays(flags: Record<string, string | boolean>): RelayEntry[] {
  const explicit = stringFlag(flags, "relay");
  if (explicit) {
    const entries: RelayEntry[] = [];
    for (const raw of explicit.split(",")) {
      const url = normalizeRelayUrl(raw);
      if (!url) throw new Error(`invalid relay URL: ${raw}`);
      entries.push({ url, host: new URL(url).hostname, latitude: null, longitude: null, source: "extra" });
    }
    return entries;
  }
  const relays = loadRelays();
  const limit = intFlag(flags, "limit");
  return limit !== null && limit >= 0 ? relays.slice(0, limit) : relays;
}
