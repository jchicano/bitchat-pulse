import { loadConfig } from "../config.js";
import { openDb } from "../store/db.js";
import { Store } from "../store/store.js";
import { intFlag } from "./args.js";

const SEVERITY: Record<string, number> = { DOWN: 0, INCOMPATIBLE: 1, DEGRADADO: 2, SILENCIOSO: 3, OK: 4 };

export function renderTable(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
  const line = (cells: readonly string[]) => cells.map((c, i) => c.padEnd(widths[i] ?? c.length)).join("  ").trimEnd();
  return [line(headers), line(widths.map((w) => "-".repeat(w))), ...rows.map(line)].join("\n");
}

/** `status`: latest semaphore state per relay, as stored by `probe`. */
export function runStatus(flags: Record<string, string | boolean>): void {
  const config = loadConfig();
  const db = openDb(config.dbPath);
  const store = new Store(db);
  try {
    const statuses = store.latestStatuses();
    if (statuses.length === 0) {
      process.stdout.write("No probe data yet. Run `npm run probe -- --limit 12` first.\n");
      return;
    }
    const limit = intFlag(flags, "limit");
    const rows = statuses
      .map((s) => {
        const probe = store.latestProbe(s.relay);
        let details: Record<string, unknown> = {};
        try {
          details = s.details ? (JSON.parse(s.details) as Record<string, unknown>) : {};
        } catch {
          details = {};
        }
        return {
          relay: s.relay,
          status: s.status,
          reason: s.reasonCode,
          handshake_ms: probe?.handshakeMs ?? null,
          eose_ms: probe?.eoseMs ?? null,
          events_in_window: typeof details.events_in_window === "number" ? details.events_in_window : null,
          coverage_seconds: typeof details.coverage_seconds === "number" ? details.coverage_seconds : null,
          software: probe?.software ?? null,
          evaluated_at: new Date(s.evaluatedAt * 1000).toISOString(),
        };
      })
      .sort((a, b) => (SEVERITY[a.status] ?? 9) - (SEVERITY[b.status] ?? 9) || a.relay.localeCompare(b.relay));

    const limited = limit !== null && limit >= 0 ? rows.slice(0, limit) : rows;
    if (flags.json === true) {
      process.stdout.write(`${JSON.stringify(limited, null, 2)}\n`);
      return;
    }

    const table = renderTable(
      ["RELAY", "STATUS", "REASON", "HS_MS", "EOSE_MS", "EVENTS", "COVERAGE_S", "EVALUATED_AT"],
      limited.map((r) => [
        r.relay,
        r.status,
        r.reason,
        r.handshake_ms === null ? "-" : String(r.handshake_ms),
        r.eose_ms === null ? "-" : String(r.eose_ms),
        r.events_in_window === null ? "-" : String(r.events_in_window),
        r.coverage_seconds === null ? "-" : String(r.coverage_seconds),
        r.evaluated_at,
      ]),
    );
    const summary = new Map<string, number>();
    for (const row of rows) summary.set(row.status, (summary.get(row.status) ?? 0) + 1);
    const summaryText = [...summary.entries()]
      .sort((a, b) => (SEVERITY[a[0]] ?? 9) - (SEVERITY[b[0]] ?? 9))
      .map(([status, count]) => `${status}=${count}`)
      .join("  ");
    process.stdout.write(
      `${table}\n\n${rows.length} relays — ${summaryText}\n` +
        `EVENTS/COVERAGE_S refer to the last ${config.thresholds.silent_after_minutes} min window of completed buckets.\n` +
        `EVENTS=0 with COVERAGE_S=0 means "not measured" (collector not running), not silence.\n`,
    );
  } finally {
    db.close();
  }
}
