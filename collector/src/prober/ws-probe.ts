import WebSocket from "ws";
import { BITCHAT_KINDS } from "../collector/events.js";

export type WsErrorCode =
  | "dns_error"
  | "tls_error"
  | "connection_refused"
  | "connection_timeout"
  | "handshake_failed"
  | "protocol_error";

export interface WsProbeResult {
  connected: boolean;
  handshakeMs: number | null;
  eoseMs: number | null;
  eoseOk: boolean;
  eoseTimeout: boolean;
  /** Reason string sent by the relay in a CLOSED frame (truncated). */
  closedReason: string | null;
  /** Relay NOTICE text (truncated). Server metadata, never event data. */
  noticeText: string | null;
  errorCode: WsErrorCode | null;
}

export interface WsProbeOptions {
  handshakeTimeoutMs: number;
  eoseTimeoutMs: number;
  userAgent: string;
  WebSocketImpl?: typeof WebSocket;
}

const MAX_RELAY_TEXT = 200;

function truncate(text: string): string {
  return text.length > MAX_RELAY_TEXT ? `${text.slice(0, MAX_RELAY_TEXT)}…` : text;
}

export function classifyWsError(error: unknown): WsErrorCode {
  const err = error as { code?: string; message?: string } | undefined;
  const code = err?.code ?? "";
  const message = (err?.message ?? String(error)).toLowerCase();
  if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "ENODATA") return "dns_error";
  if (code === "ECONNREFUSED") return "connection_refused";
  if (code === "ETIMEDOUT" || code === "ESOCKETTIMEDOUT" || message.includes("timeout") || message.includes("timed out")) {
    return "connection_timeout";
  }
  if (
    code.startsWith("ERR_TLS") ||
    code.includes("CERT") ||
    code.includes("UNABLE_TO") ||
    code.includes("SELF_SIGNED") ||
    message.includes("certificate")
  ) {
    return "tls_error";
  }
  if (message.includes("unexpected server response") || message.includes("invalid")) return "handshake_failed";
  return "protocol_error";
}

/**
 * Active but read-only health probe: opens a WebSocket, sends one REQ with
 * `limit: 1` for the Bitchat kinds and measures time to EOSE. Any EVENT payload
 * is ignored on arrival, so the prober stores no event data at all.
 * Never publishes: the only frames sent are REQ and CLOSE.
 */
export function probeWs(relayUrl: string, options: WsProbeOptions): Promise<WsProbeResult> {
  const result: WsProbeResult = {
    connected: false,
    handshakeMs: null,
    eoseMs: null,
    eoseOk: false,
    eoseTimeout: false,
    closedReason: null,
    noticeText: null,
    errorCode: null,
  };

  return new Promise<WsProbeResult>((resolve) => {
    const Impl = options.WebSocketImpl ?? WebSocket;
    const startedAt = performance.now();
    let openedAt = 0;
    let settled = false;
    let ws: WebSocket;
    let handshakeTimer: NodeJS.Timeout | null = null;
    let eoseTimer: NodeJS.Timeout | null = null;

    const cleanup = () => {
      if (handshakeTimer) clearTimeout(handshakeTimer);
      if (eoseTimer) clearTimeout(eoseTimer);
      handshakeTimer = null;
      eoseTimer = null;
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        ws.removeAllListeners();
        // terminate() on a CONNECTING socket emits 'error'; without a listener
        // that would become an uncaught exception in the host process.
        ws.on("error", () => {});
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(["CLOSE", "pulse-probe"]));
          ws.close();
        }
        ws.terminate();
      } catch {
        // The socket is already gone; nothing to clean up.
      }
      resolve(result);
    };

    try {
      ws = new Impl(relayUrl, {
        headers: { "User-Agent": options.userAgent },
        handshakeTimeout: options.handshakeTimeoutMs,
      });
    } catch (error) {
      result.errorCode = classifyWsError(error);
      resolve(result);
      return;
    }

    handshakeTimer = setTimeout(() => {
      if (!result.connected) result.errorCode = "connection_timeout";
      finish();
    }, options.handshakeTimeoutMs);

    ws.on("open", () => {
      result.connected = true;
      result.handshakeMs = Math.round(performance.now() - startedAt);
      openedAt = performance.now();
      if (handshakeTimer) clearTimeout(handshakeTimer);
      eoseTimer = setTimeout(() => {
        result.eoseTimeout = true;
        finish();
      }, options.eoseTimeoutMs);
      try {
        ws.send(JSON.stringify(["REQ", "pulse-probe", { kinds: [...BITCHAT_KINDS], limit: 1 }]));
      } catch {
        finish();
      }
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
      if (type === "EOSE") {
        result.eoseOk = true;
        result.eoseMs = Math.round(performance.now() - openedAt);
        finish();
      } else if (type === "CLOSED") {
        result.closedReason = truncate(String(msg[2] ?? ""));
        finish();
      } else if (type === "NOTICE") {
        result.noticeText = truncate(String(msg[1] ?? ""));
      }
      // EVENT frames are deliberately ignored: no event content is read.
    });

    ws.on("error", (error: Error) => {
      if (!result.connected) result.errorCode = classifyWsError(error);
      finish();
    });

    ws.on("close", () => {
      if (!result.connected && result.errorCode === null) result.errorCode = "handshake_failed";
      finish();
    });
  });
}
