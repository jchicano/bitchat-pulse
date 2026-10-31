import { createServer, type Server as NetServer, type Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { classifyWsError, probeWs } from "../src/prober/ws-probe.js";
import { startWsServer, type TestRelay } from "./utils.js";

const relays: TestRelay[] = [];
const netServers: NetServer[] = [];
const netSockets = new Set<Socket>();

afterEach(async () => {
  await Promise.all(relays.splice(0).map((r) => r.close()));
  for (const socket of netSockets) socket.destroy();
  netSockets.clear();
  await Promise.all(netServers.splice(0).map((s) => new Promise<void>((resolve) => s.close(() => resolve()))));
});

async function fakeRelay(onMessage?: Parameters<typeof startWsServer>[0]): Promise<TestRelay> {
  const relay = await startWsServer(onMessage);
  relays.push(relay);
  return relay;
}

const options = { handshakeTimeoutMs: 2000, eoseTimeoutMs: 2000, userAgent: "bitchat-pulse-test" };

describe("probeWs against a simulated relay", () => {
  it("measures handshake and EOSE, and sends only REQ/CLOSE", async () => {
    const relay = await fakeRelay((msg, ws) => {
      if (msg[0] === "REQ") {
        expect(msg[2]).toEqual({ kinds: [20000, 20001], limit: 1 });
        ws.send(JSON.stringify(["EVENT", msg[1], { id: "x", kind: 20000, content: "ignored", tags: [] }]));
        setTimeout(() => ws.send(JSON.stringify(["EOSE", msg[1]])), 30);
      }
    });
    const result = await probeWs(relay.url, options);
    expect(result.connected).toBe(true);
    expect(result.errorCode).toBeNull();
    expect(result.eoseOk).toBe(true);
    expect(result.eoseTimeout).toBe(false);
    expect(result.handshakeMs).toBeGreaterThanOrEqual(0);
    expect(result.eoseMs).toBeGreaterThanOrEqual(20);
    expect(relay.received.map((m) => m[0])).toContain("REQ");
    expect(relay.received.map((m) => m[0])).not.toContain("EVENT");
  });

  it("captures an auth-required CLOSED (D-008)", async () => {
    const relay = await fakeRelay((msg, ws) => {
      if (msg[0] === "REQ") ws.send(JSON.stringify(["CLOSED", msg[1], "auth-required: we only serve members"]));
    });
    const result = await probeWs(relay.url, options);
    expect(result.connected).toBe(true);
    expect(result.closedReason).toBe("auth-required: we only serve members");
    expect(result.eoseOk).toBe(false);
    expect(result.eoseTimeout).toBe(false);
  });

  it("captures NOTICE text and still measures EOSE", async () => {
    const relay = await fakeRelay((msg, ws) => {
      if (msg[0] === "REQ") {
        ws.send(JSON.stringify(["NOTICE", "rate-limited: slow down"]));
        ws.send(JSON.stringify(["EOSE", msg[1]]));
      }
    });
    const result = await probeWs(relay.url, options);
    expect(result.noticeText).toBe("rate-limited: slow down");
    expect(result.eoseOk).toBe(true);
  });

  it("flags an EOSE timeout when the relay never answers", async () => {
    const relay = await fakeRelay(() => {
      // Swallow the REQ, never reply.
    });
    const result = await probeWs(relay.url, { ...options, eoseTimeoutMs: 150 });
    expect(result.connected).toBe(true);
    expect(result.eoseTimeout).toBe(true);
    expect(result.eoseOk).toBe(false);
    expect(result.errorCode).toBeNull();
  });

  it("reports DOWN-style errors when nothing is listening", async () => {
    const relay = await fakeRelay();
    const port = new URL(relay.url).port;
    await relay.close();
    const result = await probeWs(`ws://127.0.0.1:${port}`, { ...options, handshakeTimeoutMs: 1000 });
    expect(result.connected).toBe(false);
    expect(result.errorCode).toBe("connection_refused");
    expect(result.eoseOk).toBe(false);
  });

  it("times out a stalled TCP handshake", async () => {
    const server = createServer((socket) => {
      // Accept TCP, never complete the WebSocket handshake.
      netSockets.add(socket);
      socket.on("close", () => netSockets.delete(socket));
    });
    netServers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("no port");
    const result = await probeWs(`ws://127.0.0.1:${address.port}`, { ...options, handshakeTimeoutMs: 200 });
    expect(result.connected).toBe(false);
    expect(result.errorCode).toBe("connection_timeout");
  });

  it("finishes when the relay drops the connection before EOSE", async () => {
    const relay = await fakeRelay((_msg, ws) => {
      ws.terminate();
    });
    const result = await probeWs(relay.url, options);
    expect(result.connected).toBe(true);
    expect(result.eoseOk).toBe(false);
    expect(result.eoseTimeout).toBe(false);
  });
});

describe("classifyWsError", () => {
  it.each([
    [{ code: "ENOTFOUND" }, "dns_error"],
    [{ code: "EAI_AGAIN" }, "dns_error"],
    [{ code: "ECONNREFUSED" }, "connection_refused"],
    [{ code: "ETIMEDOUT" }, "connection_timeout"],
    [{ message: "Opening handshake has timed out" }, "connection_timeout"],
    [{ code: "DEPTH_ZERO_SELF_SIGNED_CERT" }, "tls_error"],
    [{ message: "unable to verify the first certificate" }, "tls_error"],
    [{ message: "Unexpected server response: 521" }, "handshake_failed"],
    [{ message: "something else" }, "protocol_error"],
  ])("maps %o to %s", (error, expected) => {
    expect(classifyWsError(error)).toBe(expected);
  });
});
