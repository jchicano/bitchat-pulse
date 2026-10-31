import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_CSV_PATH,
  EXTRA_RELAY_HOSTS,
  loadRelays,
  normalizeRelayUrl,
  parseRelayCsv,
} from "../src/relays.js";

describe("normalizeRelayUrl", () => {
  it("prefixes wss:// to bare hosts (upstream CSV format)", () => {
    expect(normalizeRelayUrl("bitchat.nostr1.com")).toBe("wss://bitchat.nostr1.com");
  });

  it("keeps explicit WebSocket schemes", () => {
    expect(normalizeRelayUrl("wss://nos.lol")).toBe("wss://nos.lol");
    expect(normalizeRelayUrl("ws://127.0.0.1:8080")).toBe("ws://127.0.0.1:8080");
  });

  it("maps http(s) to ws(s)", () => {
    expect(normalizeRelayUrl("https://nos.lol")).toBe("wss://nos.lol");
    expect(normalizeRelayUrl("http://127.0.0.1:8080")).toBe("ws://127.0.0.1:8080");
  });

  it("lowercases the host and strips a bare trailing slash", () => {
    expect(normalizeRelayUrl("WSS://NOS.lol/")).toBe("wss://nos.lol");
  });

  it("accepts a bare host with an explicit port (117 upstream rows use :443)", () => {
    // The URL parser drops the default wss port; both forms are equivalent.
    expect(normalizeRelayUrl("ribo.eu.nostria.app:443")).toBe("wss://ribo.eu.nostria.app");
    expect(normalizeRelayUrl("127.0.0.1:8080")).toBe("wss://127.0.0.1:8080");
  });

  it("keeps a path when the relay lives under one", () => {
    expect(normalizeRelayUrl("wss://example.com/relay")).toBe("wss://example.com/relay");
  });

  it("rejects empty and unsupported input", () => {
    expect(normalizeRelayUrl("")).toBeNull();
    expect(normalizeRelayUrl("   ")).toBeNull();
    expect(normalizeRelayUrl("ftp://example.com")).toBeNull();
    expect(normalizeRelayUrl("not a url at all")).toBeNull();
  });
});

describe("parseRelayCsv", () => {
  const sample = [
    "# upstream_commit: abc123",
    "# rows: 2",
    "Relay URL,Latitude,Longitude",
    "bitchat.nostr1.com,40.7057,-74.0136",
    "wss://nos.lol,51.5,-0.12",
    "bitchat.nostr1.com,40.7057,-74.0136",
    "",
  ].join("\n");

  it("reads the provenance header and the rows", () => {
    const parsed = parseRelayCsv(sample);
    expect(parsed.provenance.upstream_commit).toBe("abc123");
    expect(parsed.relays.map((r) => r.url)).toEqual(["wss://bitchat.nostr1.com", "wss://nos.lol"]);
    expect(parsed.relays[0]?.latitude).toBeCloseTo(40.7057);
    expect(parsed.relays[0]?.longitude).toBeCloseTo(-74.0136);
  });

  it("deduplicates by normalized URL and counts skipped rows", () => {
    expect(parseRelayCsv(sample).skippedRows).toBe(1);
  });

  it("refuses an unexpected header", () => {
    expect(() => parseRelayCsv("nope,1,2\n")).toThrow(/unexpected relay CSV header/);
  });
});

describe("versioned relay list (D-009)", () => {
  it("loads the 441 upstream rows as 326 unique relays, plus the extra built-in", () => {
    // Verified 2026-10-31: the upstream CSV has 441 rows but only 326 distinct
    // endpoints after normalization, because 115 rows repeat a host as
    // `host` and `host:443` (the URL parser drops the default wss port).
    const relays = loadRelays();
    expect(relays).toHaveLength(327);
    expect(relays.filter((r) => r.source === "upstream_csv")).toHaveLength(326);
    const extras = relays.filter((r) => r.source === "extra");
    expect(extras.map((r) => r.host)).toEqual([...EXTRA_RELAY_HOSTS]);
  });

  it("collapses `host` and `host:443` into one endpoint", () => {
    const parsed = parseRelayCsv(
      ["Relay URL,Latitude,Longitude", "relay.example.com,1,2", "relay.example.com:443,1,2"].join("\n"),
    );
    expect(parsed.relays.map((r) => r.url)).toEqual(["wss://relay.example.com"]);
    expect(parsed.skippedRows).toBe(1);
  });

  it("every entry is a normalized, unique wss:// URL", () => {
    const urls = loadRelays().map((r) => r.url);
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of urls) expect(url.startsWith("wss://")).toBe(true);
  });

  it("the pinned CSV carries its provenance header", () => {
    const parsed = parseRelayCsv(readFileSync(DEFAULT_CSV_PATH, "utf8"));
    expect(parsed.provenance.upstream_commit).toBe("04995f68e470a18d1fc99f86fa326c2a87bab4f2");
    expect(parsed.provenance.rows).toBe("441");
    expect(parsed.provenance["Upstream source"]).toContain("raw.githubusercontent.com/permissionlesstech/bitchat");
  });
});
