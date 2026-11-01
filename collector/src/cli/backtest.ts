import { buildRealReport, runSyntheticBacktest, type BacktestReport } from "../detection/backtest.js";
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

function renderReport(report: BacktestReport): string {
  const lines = [
    `Backtest (${report.mode})  window=${report.windowSeconds}s windows=${report.windowCount} cells=${report.cellCount}`,
  ];
  if (report.mode === "synthetic") {
    lines.push(
      `injected=${report.injectedPeaks} tp=${report.truePositives} fp=${report.falsePositives} ` +
        `missed=${report.missed} gated=${report.gated} inconclusive_as_expected=${report.inconclusiveAsExpected}`,
      `precision=${report.precision ?? "n/a"} recall=${report.recall ?? "n/a"}`,
    );
  } else {
    lines.push(
      `peaks=${report.truePositives} inconclusive=${report.gated} ` +
        `(no labels on real traffic: these are raw detector outputs, not accuracy)`,
    );
  }
  lines.push("notes:");
  for (const note of report.notes) lines.push(`  - ${note}`);
  return `${lines.join("\n")}\n`;
}

/** `backtest`: labelled synthetic benchmark, or an honest report of real data. */
export function runBacktest(flags: Record<string, string | boolean>): void {
  const config = loadConfig();

  if (flags.synthetic === true) {
    const report = runSyntheticBacktest(config.thresholds);
    process.stdout.write(flags.json === true ? `${JSON.stringify(report, null, 2)}\n` : renderReport(report));
    return;
  }

  const db = openDb(config.dbPath);
  const store = new Store(db);
  try {
    const range = resolveRange(flags, config.thresholds.detection_lookback_days);
    const result = runDetection(store, config.thresholds, range, { dryRun: true });
    const report = buildRealReport(store, config.thresholds, range, result);
    if (flags.json === true) {
      process.stdout.write(`${JSON.stringify({ range, stats: result.stats, report }, null, 2)}\n`);
      return;
    }
    process.stdout.write(
      `Range ${shortIso(range.from)} .. ${shortIso(range.to)}\n` +
        `${renderReport(report)}\n` +
        `raw outputs: pico=${result.stats.peaks} no_concluyente=${result.stats.inconclusive} ` +
        `not_peak=${JSON.stringify(result.stats.notPeak)}\n`,
    );
    if (result.stats.cells === 0) {
      process.stdout.write("\nInsufficient real data: no buckets in range. Run `npm run collect` first.\n");
      return;
    }
    const limit = intFlag(flags, "limit") ?? 20;
    const shown = result.candidates.slice(0, limit);
    if (shown.length > 0) {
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
    }
  } finally {
    db.close();
  }
}
