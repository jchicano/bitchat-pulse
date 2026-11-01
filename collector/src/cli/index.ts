#!/usr/bin/env node
import { parseArgs } from "./args.js";
import { runAnomalies } from "./anomalies.js";
import { runBackup } from "./backup.js";
import { runBacktest } from "./backtest.js";
import { runCollect } from "./collect.js";
import { runDetect } from "./detect.js";
import { runExport } from "./export.js";
import { runProbe } from "./probe.js";
import { runServe } from "../server/serve.js";
import { runStatus } from "./status.js";

const USAGE = `bitchat-pulse collector (unofficial, passive, aggregates only)

Usage:
  pulse collect   [--limit N | --relay wss://a,wss://b] [--duration-seconds N]
  pulse probe     [--limit N | --relay wss://a,wss://b]
  pulse status    [--limit N] [--json]
  pulse detect    [--since 14d] [--until ISO] [--dry-run] [--reset] [--limit N] [--json]
  pulse anomalies [--last 24h | --since 7d] [--state pico|no_concluyente] [--limit N] [--json]
  pulse backtest  [--since 14d] [--until ISO] [--synthetic] [--limit N] [--json]
  pulse export    [--out DIR] [--every SECONDS]
  pulse backup    [--out DIR] [--keep DAYS]
  pulse serve     [--limit N] [--no-collect] [--no-probe]

Config:  config/thresholds.json (falls back to config/thresholds.example.json)
Env:     PULSE_CONFIG, PULSE_DB, PULSE_LOG_LEVEL=debug|info|warn|error
Privacy: no message content, pubkeys, nicknames or event ids are ever stored.
`;

async function main(): Promise<void> {
  // `pulse ... | head` closes stdout early; exiting quietly is the polite
  // behaviour for a CLI that writes tables.
  process.stdout.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EPIPE") process.exit(0);
    throw error;
  });
  const { command, flags } = parseArgs(process.argv.slice(2));
  switch (command) {
    case "collect":
      await runCollect(flags);
      return;
    case "probe":
      await runProbe(flags);
      return;
    case "status":
      runStatus(flags);
      return;
    case "detect":
      runDetect(flags);
      return;
    case "anomalies":
      runAnomalies(flags);
      return;
    case "backtest":
      runBacktest(flags);
      return;
    case "export":
      runExport(flags);
      return;
    case "backup":
      await runBackup(flags);
      return;
    case "serve":
      await runServe(flags);
      return;
    default:
      process.stdout.write(USAGE);
      process.exitCode = command.length === 0 || command === "help" ? 0 : 64;
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`fatal: ${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
