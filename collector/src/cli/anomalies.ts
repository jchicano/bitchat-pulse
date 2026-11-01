import { loadConfig } from "../config.js";
import { openDb } from "../store/db.js";
import { Store } from "../store/store.js";
import { intFlag, stringFlag } from "./args.js";
import { renderTable } from "./status.js";
import { iso, parseDuration, resolveRange } from "./time.js";

function shortIso(sec: number): string {
  return `${iso(sec).slice(0, 16)}Z`;
}

/** `anomalies`: list stored peaks and inconclusive candidates. */
export function runAnomalies(flags: Record<string, string | boolean>): void {
  const config = loadConfig();
  const db = openDb(config.dbPath);
  const store = new Store(db);
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const last = stringFlag(flags, "last");
    const range =
      last === null
        ? resolveRange(flags, 1, nowSec)
        : { from: nowSec - parseDuration(last), to: nowSec };
    const state = stringFlag(flags, "state");
    if (state !== null && state !== "pico" && state !== "no_concluyente") {
      throw new Error(`--state must be "pico" or "no_concluyente", got ${state}`);
    }
    const limit = intFlag(flags, "limit") ?? 100;
    const rows = store.listAnomalies({ from: range.from, to: range.to, state: state ?? undefined, limit });

    if (flags.json === true) {
      process.stdout.write(`${JSON.stringify({ range, state, limit, rows }, null, 2)}\n`);
      return;
    }
    if (rows.length === 0) {
      process.stdout.write(
        `No anomalies between ${shortIso(range.from)} and ${shortIso(range.to)}${state ? ` with state=${state}` : ""}.\n` +
          `Run \`npm run detect\` first; a cold baseline produces no candidates by design.\n`,
      );
      return;
    }

    const table = renderTable(
      ["WINDOW", "GEOHASH", "KIND", "EVENTS", "BASELINE", "SCORE", "STATE", "REASON"],
      rows.map((r) => [
        shortIso(r.windowStart),
        r.geohash,
        String(r.kind),
        String(r.events),
        r.baselineEvents.toFixed(1),
        r.score.toFixed(2),
        r.state,
        r.reason,
      ]),
    );
    const peaks = rows.filter((r) => r.state === "pico").length;
    process.stdout.write(
      `${table}\n\n${rows.length} rows (limit ${limit}) — pico=${peaks} no_concluyente=${rows.length - peaks}\n` +
        `z_threshold=${config.thresholds.detection_z_threshold} ` +
        `min_events=${config.thresholds.detection_min_absolute_events}\n`,
    );
  } finally {
    db.close();
  }
}
