import WebSocket from "ws";
import type { Logger } from "../log.js";
import { BITCHAT_KINDS, parseObservedEvent, type ObservedEvent } from "./events.js";
import { DedupeCache } from "./dedupe.js";

export interface SubscriptionClientOptions {
  relay: string;
  sinceSeconds: number;
  dedupeCacheSize: number;
  reconnectInitialBackoffMs: number;
  reconnectMaxBackoffMs: number;
  userAgent: string;
  log: Logger;
  onEvent: (event: ObservedEvent) => void;
  onOpen?: () => void;
  onClose?: (info: { code: number | null }) => void;
  /** Test seam: alternate WebSocket implementation. */
  WebSocketImpl?: typeof WebSocket;
  random?: () => number;
  now?: () => number;
}

const MAX_RELAY_TEXT = 200;

function truncate(text: string): string {
  return text.length > MAX_RELAY_TEXT ? `${text.slice(0, MAX_RELAY_TEXT)}…` : text;
}

/**
 * Passive, read-only subscription to one relay. Sends a single REQ per
 * connection and CLOSE on shutdown. It never sends EVENT, so it cannot publish.
 */
export class SubscriptionClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private stopped = false;
  private attempts = 0;
  private readonly dedupe: DedupeCache;
  private readonly subId: string;
  private readonly Impl: typeof WebSocket;

  constructor(private readonly options: SubscriptionClientOptions) {
    this.dedupe = new DedupeCache(options.dedupeCacheSize);
    this.Impl = options.WebSocketImpl ?? WebSocket;
    this.subId = `pulse-${Math.floor((options.random ?? Math.random)() * 1e9).toString(36)}`;
  }

  start(): void {
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(["CLOSE", this.subId]));
        ws.close();
      } catch {
        ws.terminate();
      }
    }
  }

  private nowSec(): number {
    return Math.floor((this.options.now ?? Date.now)() / 1000);
  }

  private connect(): void {
    if (this.stopped) return;
    const { relay, log } = this.options;
    let ws: WebSocket;
    try {
      ws = new this.Impl(relay, { headers: { "User-Agent": this.options.userAgent } });
    } catch (error) {
      log.warn("subscription connect threw", { relay, error: String(error) });
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.on("open", () => {
      const filter = { kinds: [...BITCHAT_KINDS], since: this.nowSec() - this.options.sinceSeconds };
      ws.send(JSON.stringify(["REQ", this.subId, filter]));
      log.info("subscribed", { relay, kinds: filter.kinds });
      this.options.onOpen?.();
    });

    ws.on("message", (data: WebSocket.RawData) => {
      let msg: unknown;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (!Array.isArray(msg)) return;
      const [type] = msg;
      if (type === "EVENT") {
        const event = parseObservedEvent(msg[2]);
        if (!event) return;
        if (!this.dedupe.addIfNew(event.id)) return;
        this.options.onEvent(event);
      } else if (type === "EOSE") {
        this.attempts = 0;
        log.debug("eose", { relay });
      } else if (type === "CLOSED") {
        log.warn("relay closed subscription", { relay, reason: truncate(String(msg[2] ?? "")) });
      } else if (type === "NOTICE") {
        log.info("relay notice", { relay, notice: truncate(String(msg[1] ?? "")) });
      }
    });

    ws.on("error", (error: Error) => {
      log.warn("subscription error", { relay, error: error.message });
    });

    ws.on("close", (code: number) => {
      if (this.ws === ws) this.ws = null;
      this.options.onClose?.({ code });
      if (!this.stopped) {
        log.info("subscription closed, reconnecting", { relay, code });
        this.scheduleReconnect();
      }
    });
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    this.attempts += 1;
    const { reconnectInitialBackoffMs, reconnectMaxBackoffMs, relay, log } = this.options;
    const exponential = Math.min(
      reconnectMaxBackoffMs,
      reconnectInitialBackoffMs * 2 ** Math.min(this.attempts - 1, 20),
    );
    const jitter = 0.5 + (this.options.random ?? Math.random)();
    const delay = Math.round(exponential * jitter);
    log.info("reconnect scheduled", { relay, attempt: this.attempts, delay_ms: delay });
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
    this.reconnectTimer.unref?.();
  }
}
