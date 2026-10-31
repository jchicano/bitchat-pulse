import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { REPO_ROOT } from "./config.js";

export type RelaySource = "upstream_csv" | "extra";

export interface RelayEntry {
  /** Normalized WebSocket URL, e.g. `wss://nos.lol`. */
  url: string;
  host: string;
  /** City-level coordinates published by the upstream directory. Null for extras. */
  latitude: number | null;
  longitude: number | null;
  source: RelaySource;
}

/**
 * Relays added on top of the upstream CSV.
 * D-009: relay.damus.io is the only relay built into the Bitchat client that is
 * missing from `relays/online_relays_gps.csv` (verified 2026-10-31, FACTS.md H-4).
 */
export const EXTRA_RELAY_HOSTS: readonly string[] = ["relay.damus.io"];

export const DEFAULT_CSV_PATH = resolve(REPO_ROOT, "config", "online_relays_gps.csv");

/** Normalize a relay reference to a WebSocket URL. Returns null when unusable. */
export function normalizeRelayUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  // Only `scheme://` counts as a scheme: upstream rows include bare `host:port`
  // (117 rows end in `:443`), which must not be parsed as a URL scheme.
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `wss://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }
  switch (parsed.protocol) {
    case "ws:":
    case "wss:":
      break;
    case "http:":
      parsed.protocol = "ws:";
      break;
    case "https:":
      parsed.protocol = "wss:";
      break;
    default:
      return null;
  }
  if (parsed.hostname.length === 0 || /\s/.test(parsed.hostname)) return null;
  // Note: assigning `parsed.pathname = ""` does not remove the trailing slash
  // (the URL parser normalizes it back to "/"), so build the string explicitly.
  const path = parsed.pathname === "/" ? "" : parsed.pathname;
  return `${parsed.protocol}//${parsed.host}${path}${parsed.search}`;
}

export interface ParsedRelayCsv {
  relays: RelayEntry[];
  provenance: Record<string, string>;
  skippedRows: number;
}

/**
 * Parse the versioned upstream CSV. Lines starting with `#` are the provenance
 * header written by scripts/refresh-relays.sh (see config/RELAYS.md).
 * Only the CSV structure is read here; no event data is involved.
 */
export function parseRelayCsv(text: string): ParsedRelayCsv {
  const provenance: Record<string, string> = {};
  const relays: RelayEntry[] = [];
  const seen = new Set<string>();
  let headerChecked = false;
  let skippedRows = 0;

  for (const line of text.split(/\r?\n/)) {
    if (line.trim().length === 0) continue;
    if (line.startsWith("#")) {
      const match = /^#\s*([^:]+):\s*(.*)$/.exec(line);
      if (match && match[1] && match[2] !== undefined) {
        provenance[match[1].trim()] = match[2].trim();
      }
      continue;
    }
    if (!headerChecked) {
      headerChecked = true;
      if (/^Relay URL,Latitude,Longitude/.test(line)) continue;
      throw new Error(`unexpected relay CSV header: ${line}`);
    }
    const [rawUrl = "", rawLat = "", rawLon = ""] = line.split(",");
    const url = normalizeRelayUrl(rawUrl);
    if (!url || seen.has(url)) {
      skippedRows += 1;
      continue;
    }
    const latitude = Number.parseFloat(rawLat);
    const longitude = Number.parseFloat(rawLon);
    seen.add(url);
    relays.push({
      url,
      host: new URL(url).hostname,
      latitude: Number.isFinite(latitude) ? latitude : null,
      longitude: Number.isFinite(longitude) ? longitude : null,
      source: "upstream_csv",
    });
  }
  return { relays, provenance, skippedRows };
}

/** Upstream CSV plus the extra relays from D-009, deduplicated by URL. */
export function loadRelays(csvPath = DEFAULT_CSV_PATH): RelayEntry[] {
  const { relays } = parseRelayCsv(readFileSync(csvPath, "utf8"));
  const seen = new Set(relays.map((r) => r.url));
  for (const host of EXTRA_RELAY_HOSTS) {
    const url = normalizeRelayUrl(host);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    relays.push({ url, host: new URL(url).hostname, latitude: null, longitude: null, source: "extra" });
  }
  return relays;
}
