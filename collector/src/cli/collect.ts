import { loadConfig } from "../config.js";
import { createLogger } from "../log.js";
import { openDb } from "../store/db.js";
import { Store } from "../store/store.js";
import { Aggregator } from "../collector/aggregator.js";
import { SubscriptionClient } from "../collector/client.js";
import { mapWithConcurrency, sleep } from "../prober/index.js";
import { intFlag } from "./args.js";
import { selectRelays } from "./select.js";

/**
 * `collect`: passive subscriptions only (REQ/CLOSE, never EVENT), aggregates
 * counts per (relay, truncated geohash, 5-minute bucket, kind).
 */
export async function runCollect(flags: Record<string, string | boolean>): Promise<void> {
  const config = loadConfig();
  const t = config.thresholds;
  const log = createLogger((process.env.PULSE_LOG_LEVEL as "debug" | "info" | "warn" | "error") ?? "info");
  const relays = selectRelays(flags);
  const durationSeconds = intFlag(flags, "duration-seconds");
  const db = openDb(config.dbPath);
  const store = new Store(db);

  const aggregator = new Aggregator({
    bucketMinutes: t.bucket_minutes,
    geohashMaxPrecision: t.geohash_max_precision,
    maxFutureSkewSeconds: t.max_future_skew_seconds,
  });

  const nowSec = () => Math.floor(Date.now() / 1000);
  const sessions = new Map<string, number>();
  const clients: SubscriptionClient[] = [];
  let flushing = false;

  const flush = () => {
    const rows = aggregator.drain();
    if (rows.length === 0) return;
    store.flushBuckets(rows);
    log.info("buckets flushed", {
      rows: rows.length,
      events: rows.reduce((acc, r) => acc + r.count, 0),
    });
  };

  log.info("collect starting", {
    relays: relays.length,
    db: config.dbPath,
    config: config.configPath,
    bucket_minutes: t.bucket_minutes,
    geohash_max_precision: t.geohash_max_precision,
  });

  for (const relay of relays) {
    // Close sessions left open by a previous unclean shutdown.
    store.closeOpenSessions(relay.url, nowSec());
    const client = new SubscriptionClient({
      relay: relay.url,
      sinceSeconds: t.subscribe_since_seconds,
      dedupeCacheSize: t.dedupe_cache_size,
      reconnectInitialBackoffMs: t.reconnect_initial_backoff_ms,
      reconnectMaxBackoffMs: t.reconnect_max_backoff_ms,
      userAgent: config.userAgent,
      log,
      onEvent: (event) => {
        aggregator.add(relay.url, event);
      },
      onOpen: () => {
        sessions.set(relay.url, store.openSession(relay.url, nowSec()));
      },
      onClose: () => {
        const sessionId = sessions.get(relay.url);
        if (sessionId !== undefined) {
          store.closeSession(sessionId, nowSec());
          sessions.delete(relay.url);
        }
      },
    });
    clients.push(client);
  }

  // Open connections in bounded batches; every selected relay ends up subscribed.
  await mapWithConcurrency(clients, t.max_concurrent_subscriptions, async (client) => {
    client.start();
    await sleep(25);
  });

  const flushTimer = setInterval(() => {
    if (flushing) return;
    flushing = true;
    try {
      flush();
    } finally {
      flushing = false;
    }
  }, t.collector_flush_interval_ms);

  const statsTimer = setInterval(() => {
    log.info("collector stats", { ...aggregator.counters, pending_buckets: aggregator.pendingCount });
  }, 60000);

  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info("collect stopping", { signal });
    clearInterval(flushTimer);
    clearInterval(statsTimer);
    for (const client of clients) client.stop();
    for (const [relay, sessionId] of sessions) store.closeSession(sessionId, nowSec());
    sessions.clear();
    flush();
    log.info("collect stopped", { ...aggregator.counters });
    db.close();
    process.exit(0);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  if (durationSeconds !== null) {
    setTimeout(() => shutdown("duration elapsed"), durationSeconds * 1000);
  }
}
