import type { AddressInfo } from "node:net";
import { WebSocketServer, type WebSocket } from "ws";

export interface TestRelay {
  url: string;
  server: WebSocketServer;
  /** Every frame the fake relay received from the client, parsed. */
  received: unknown[][];
  connections: number;
  close: () => Promise<void>;
}

/** Local throwaway Nostr relay for prober/subscription tests. */
export async function startWsServer(
  onMessage?: (msg: unknown[], ws: WebSocket) => void,
): Promise<TestRelay> {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const received: unknown[][] = [];
  const relay: TestRelay = {
    url: `ws://127.0.0.1:${port}`,
    server,
    received,
    connections: 0,
    close: async () => {
      for (const client of server.clients) client.terminate();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
  server.on("connection", (ws) => {
    relay.connections += 1;
    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString()) as unknown[];
      received.push(msg);
      onMessage?.(msg, ws);
    });
  });
  return relay;
}

export async function waitFor(condition: () => boolean, timeoutMs = 8000, intervalMs = 10): Promise<void> {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error("timed out waiting for condition");
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
