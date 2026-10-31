import { afterEach, describe, expect, it } from "vitest";
import { SubscriptionClient } from "../src/collector/client.js";
import type { ObservedEvent } from "../src/collector/events.js";
import { createLogger } from "../src/log.js";
import { startWsServer, waitFor, type TestRelay } from "./utils.js";

const relays: TestRelay[] = [];
const clients: SubscriptionClient[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) client.stop();
  await Promise.all(relays.splice(0).map((r) => r.close()));
});

const log = createLogger("error");

function makeClient(relay: TestRelay, events: ObservedEvent[], extra: { onOpen?: () => void } = {}) {
  const client = new SubscriptionClient({
    relay: relay.url,
    sinceSeconds: 300,
    dedupeCacheSize: 100,
    reconnectInitialBackoffMs: 20,
    reconnectMaxBackoffMs: 100,
    userAgent: "bitchat-pulse-test",
    log,
    onEvent: (event) => events.push(event),
    random: () => 0.5,
    ...extra,
  });
  clients.push(client);
  return client;
}

function fakeEvent(id: string, kind = 20000) {
  return {
    id: id.padEnd(64, "0"),
    kind,
    created_at: 1_700_000_000,
    pubkey: "f".repeat(64),
    content: "never stored",
    tags: [["g", "dr5regw3"]],
  };
}

describe("SubscriptionClient against a simulated relay", () => {
  it("subscribes passively to kinds 20000/20001 with a since filter", async () => {
    const relay = await startWsServer();
    relays.push(relay);
    const events: ObservedEvent[] = [];
    makeClient(relay, events).start();
    await waitFor(() => relay.received.length > 0);
    const req = relay.received.find((m) => m[0] === "REQ");
    expect(req).toBeDefined();
    expect(req?.[2]).toMatchObject({ kinds: [20000, 20001] });
    expect(typeof (req?.[2] as { since: number }).since).toBe("number");
  });

  it("counts each event id once and ignores other kinds", async () => {
    const relay = await startWsServer((msg, ws) => {
      if (msg[0] !== "REQ") return;
      ws.send(JSON.stringify(["EVENT", msg[1], fakeEvent("a")]));
      ws.send(JSON.stringify(["EVENT", msg[1], fakeEvent("a")]));
      ws.send(JSON.stringify(["EVENT", msg[1], fakeEvent("b", 20001)]));
      ws.send(JSON.stringify(["EVENT", msg[1], fakeEvent("c", 1)]));
      ws.send(JSON.stringify(["EOSE", msg[1]]));
    });
    relays.push(relay);
    const events: ObservedEvent[] = [];
    makeClient(relay, events).start();
    await waitFor(() => events.length >= 2);
    expect(events.map((e) => e.kind).sort()).toEqual([20000, 20001]);
    expect(events.every((e) => e.geohash === "dr5regw3")).toBe(true);
    expect(JSON.stringify(events)).not.toContain("never stored");
  });

  it("sends CLOSE on stop and never publishes an EVENT frame", async () => {
    const relay = await startWsServer((msg, ws) => {
      if (msg[0] === "REQ") ws.send(JSON.stringify(["EOSE", msg[1]]));
    });
    relays.push(relay);
    const events: ObservedEvent[] = [];
    const client = makeClient(relay, events);
    client.start();
    await waitFor(() => relay.received.some((m) => m[0] === "REQ"));
    client.stop();
    await waitFor(() => relay.received.some((m) => m[0] === "CLOSE"));
    expect(relay.received.map((m) => m[0])).not.toContain("EVENT");
  });

  it("reconnects after the relay drops the connection", async () => {
    const relay = await startWsServer((msg, ws) => {
      if (msg[0] === "REQ") ws.send(JSON.stringify(["EOSE", msg[1]]));
    });
    relays.push(relay);
    const events: ObservedEvent[] = [];
    makeClient(relay, events).start();
    await waitFor(() => relay.connections === 1);
    for (const socket of relay.server.clients) socket.terminate();
    await waitFor(() => relay.connections >= 2);
    expect(relay.connections).toBeGreaterThanOrEqual(2);
  });

  it("opens a listening session callback on connect", async () => {
    const relay = await startWsServer();
    relays.push(relay);
    const events: ObservedEvent[] = [];
    let opened = 0;
    makeClient(relay, events, { onOpen: () => (opened += 1) }).start();
    await waitFor(() => opened === 1);
    expect(opened).toBe(1);
  });
});
