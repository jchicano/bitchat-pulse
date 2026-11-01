import { buildRealReport } from "../detection/backtest.js";
import { runDetection } from "../detection/engine.js";
import { loadConfig } from "../config.js";
import { openDb } from "../store/db.js";
import { Store } from "../store/store.js";
import { intFlag } from "./args.js";
import { renderTable } from "./status.js";
import { iso, resolveRange } from "./time.js";

function shortIso(sec: number): string {
  return `${iso(sec).slice(0, 16)}Z`;
}

/** `detect`: replay stored buckets, score every window, store candidates. */
export function runDetect(flags: Record<string, string | boolean>): void {
  const config = loadConfig();
  const db = openDb(config.dbPath);
  const store = new Store(db);
  try {
    const range = resolveRange(flags, config.thresholds.detection_lookback_days);
    const dryRun = flags["dry-run"] === true;
    if (flags.reset === true && !dryRun) store.deleteAnomalies(range.from, range.to);
    const result = runDetection(store, config.thresholds, range, { dryRun });
    const report = buildRealReport(store, config.thresholds, range, result);
    const limit = intFlag(flags, "limit") ?? 50;
    const shown = result.candidates.slice(0, limit);

    if (flags.json === true) {
      process.stdout.write(
        `${JSON.stringify({ range, dryRun, stats: result.stats, candidates: shown, report }, null, 2)}\n`,
      );
      return;
    }

    const notPeak = Object.entries(result.stats.notPeak)
      .sort((a, b) => b[1] - a[1])
      .map(([reason, count]) => `${reason}=${count}`)
      .join("  ");
    process.stdout.write(
      `Detection ${shortIso(range.from)} .. ${shortIso(range.to)}${dryRun ? " (dry-run: nothing stored)" : ""}\n` +
        `windows=${result.stats.windows} cells=${result.stats.cells} assessments=${result.stats.assessments}\n` +
        `candidates=${result.stats.candidates} pico=${result.stats.peaks} no_concluyente=${result.stats.inconclusive} stored=${result.stats.stored}\n` +
        (notPeak ? `skipped: ${notPeak}\n` : ""),
    );

    if (result.candidates.length === 0) {
      process.stdout.write(
        `\nNo candidates. Cold start is expected until each slot reaches ` +
          `${config.thresholds.detection_min_observations} observations: with ` +
          `${config.thresholds.bucket_minutes}-minute buckets a (day-of-week, hour) slot ` +
          `collects ${Math.round(3600 / (config.thresholds.bucket_minutes * 60))} per hour of coverage. ` +
          `See docs/DETECTION.md.\n`,
      );
      return;
    }

    const table = renderTable(
      ["WINDOW", "GEOHASH", "KIND", "EVENTS", "BASELINE", "SCORE", "STATE", "REASON"],
      shown.map((c) => [
        shortIso(c.windowStart),
        c.geohash,
        String(c.kind),
        String(c.events),
        c.baselineEvents.toFixed(1),
        c.score.toFixed(2),
        c.state,
        c.reason,
      ]),
    );
    process.stdout.write(`\n${table}\n`);
    if (result.candidates.length > shown.length) {
      process.stdout.write(`... ${result.candidates.length - shown.length} more (use --limit)\n`);
    }
  } finally {
    db.close();
  }
}
