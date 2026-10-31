#!/usr/bin/env node
import { parseArgs } from "./args.js";
import { runCollect } from "./collect.js";
import { runProbe } from "./probe.js";
import { runStatus } from "./status.js";

const USAGE = `bitchat-pulse collector (unofficial, passive, aggregates only)

Usage:
  pulse collect [--limit N | --relay wss://a,wss://b] [--duration-seconds N]
  pulse probe   [--limit N | --relay wss://a,wss://b]
  pulse status  [--limit N] [--json]

Config:  config/thresholds.json (falls back to config/thresholds.example.json)
Env:     PULSE_CONFIG, PULSE_DB, PULSE_LOG_LEVEL=debug|info|warn|error
Privacy: no message content, pubkeys, nicknames or event ids are ever stored.
`;

async function main(): Promise<void> {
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
    default:
      process.stdout.write(USAGE);
      process.exitCode = command.length === 0 || command === "help" ? 0 : 64;
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`fatal: ${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
