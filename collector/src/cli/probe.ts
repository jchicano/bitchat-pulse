import type { AppConfig } from "../config.js";
import { loadConfig } from "../config.js";
import { createLogger, type Logger } from "../log.js";
import { openDb } from "../store/db.js";
import { Store } from "../store/store.js";
import { probeFleet } from "../prober/index.js";
import { evaluateRelay } from "../classifier/evaluate.js";
import type { RelayEntry } from "../relays.js";
import { selectRelays } from "./select.js";

export interface ProbeOnceResult {
  relayCount: number;
  elapsedSeconds: number;
  counts: Record<string, number>;
}

/** Probes and classifies a relay list once. Shared by the CLI and `serve`. */
export async function probeOnce(
  config: AppConfig,
  relays: readonly RelayEntry[],
  log: Logger,
): Promise<ProbeOnceResult> {
  const db = openDb(config.dbPath);
  const store = new Store(db);
  const started = Date.now();
  const counts = new Map<string, number>();

  log.info("probe starting", { relays: relays.length, db: config.dbPath, config: config.configPath });

  try {
    await probeFleet(
      relays.map((r) => r.url),
      config,
      (record) => {
        store.insertProbe(record);
        const nowSec = Math.floor(Date.now() / 1000);
        const result = evaluateRelay(store, record.relay, record, config.thresholds, nowSec);
        store.insertStatus({
          relay: record.relay,
          evaluatedAt: nowSec,
          status: result.status,
          reasonCode: result.reasonCode,
          details: result.details,
        });
        counts.set(result.status, (counts.get(result.status) ?? 0) + 1);
        log.info("probed", {
          relay: record.relay,
          status: result.status,
          reason: result.reasonCode,
          handshake_ms: record.handshakeMs,
          eose_ms: record.eoseMs,
          http: record.nip11HttpStatus,
        });
      },
    );
  } finally {
    db.close();
  }

  return {
    relayCount: relays.length,
    elapsedSeconds: (Date.now() - started) / 1000,
    counts: Object.fromEntries(counts),
  };
}

/** `probe`: NIP-11 + WS/EOSE for each relay, then classify and persist. */
export async function runProbe(flags: Record<string, string | boolean>): Promise<void> {
  const config = loadConfig();
  const log = createLogger((process.env.PULSE_LOG_LEVEL as "debug" | "info" | "warn" | "error") ?? "info");
  const relays = selectRelays(flags);
  const result = await probeOnce(config, relays, log);

  const lines = [`Probed ${result.relayCount} relays in ${result.elapsedSeconds.toFixed(1)}s`];
  for (const status of [...Object.keys(result.counts)].sort()) {
    lines.push(`  ${status.padEnd(12)} ${result.counts[status]}`);
  }
  lines.push("Run `npm run status` for the per-relay table.");
  process.stdout.write(`${lines.join("\n")}\n`);
}
