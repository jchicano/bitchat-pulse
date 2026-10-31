import { loadConfig } from "../config.js";
import { createLogger } from "../log.js";
import { openDb } from "../store/db.js";
import { Store } from "../store/store.js";
import { probeFleet } from "../prober/index.js";
import { evaluateRelay } from "../classifier/evaluate.js";
import { selectRelays } from "./select.js";

/** `probe`: NIP-11 + WS/EOSE for each relay, then classify and persist. */
export async function runProbe(flags: Record<string, string | boolean>): Promise<void> {
  const config = loadConfig();
  const log = createLogger((process.env.PULSE_LOG_LEVEL as "debug" | "info" | "warn" | "error") ?? "info");
  const relays = selectRelays(flags);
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

  const elapsed = (Date.now() - started) / 1000;
  const lines = [`Probed ${relays.length} relays in ${elapsed.toFixed(1)}s`];
  for (const status of [...counts.keys()].sort()) lines.push(`  ${status.padEnd(12)} ${counts.get(status)}`);
  lines.push("Run `npm run status` for the per-relay table.");
  process.stdout.write(`${lines.join("\n")}\n`);
}
