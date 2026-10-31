import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { probeNip11, relayHttpUrl } from "../src/prober/nip11.js";

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise<void>((resolve) => s.close(() => resolve()))));
});

async function startHttp(handler: Parameters<typeof createServer>[0]): Promise<string> {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  return `ws://127.0.0.1:${port}`;
}

const options = { timeoutMs: 2000, userAgent: "bitchat-pulse-test" };

describe("relayHttpUrl", () => {
  it("maps WebSocket schemes to HTTP for NIP-11", () => {
    expect(relayHttpUrl("wss://nos.lol")).toBe("https://nos.lol/");
    expect(relayHttpUrl("ws://127.0.0.1:8080")).toBe("http://127.0.0.1:8080/");
  });
});

describe("probeNip11 against a local HTTP server", () => {
  it("reads software, version, NIPs and limitation flags", async () => {
    const relay = await startHttp((req, res) => {
      expect(req.headers.accept).toBe("application/nostr+json");
      expect(req.headers["user-agent"]).toBe("bitchat-pulse-test");
      res.setHeader("content-type", "application/nostr+json");
      res.end(
        JSON.stringify({
          software: "git+https://github.com/hoytech/strfry.git",
          version: "0.9.6",
          supported_nips: [1, 11, 40],
          limitation: { auth_required: false, payment_required: false, min_pow_difficulty: 0 },
        }),
      );
    });
    const result = await probeNip11(relay, options);
    expect(result.httpStatus).toBe(200);
    expect(result.software).toContain("strfry");
    expect(result.version).toBe("0.9.6");
    expect(result.supportedNips).toEqual([1, 11, 40]);
    expect(result.authRequired).toBe(false);
    expect(result.paymentRequired).toBe(false);
    expect(result.minPowDifficulty).toBe(0);
  });

  it("captures auth/payment/PoW requirements (D-008)", async () => {
    const relay = await startHttp((_req, res) => {
      res.end(
        JSON.stringify({
          limitation: { auth_required: true, payment_required: true, restricted_writes: true, min_pow_difficulty: 16 },
        }),
      );
    });
    const result = await probeNip11(relay, options);
    expect(result.authRequired).toBe(true);
    expect(result.paymentRequired).toBe(true);
    expect(result.restrictedWrites).toBe(true);
    expect(result.minPowDifficulty).toBe(16);
  });

  it("tolerates a non-JSON response (relay without NIP-11)", async () => {
    const relay = await startHttp((_req, res) => {
      res.setHeader("content-type", "text/html");
      res.end("<html>not a nostr document</html>");
    });
    const result = await probeNip11(relay, options);
    expect(result.httpStatus).toBe(200);
    expect(result.software).toBeNull();
    expect(result.authRequired).toBeNull();
  });

  it("records an HTTP error status without inventing fields", async () => {
    const relay = await startHttp((_req, res) => {
      res.statusCode = 521;
      res.end("origin down");
    });
    const result = await probeNip11(relay, options);
    expect(result.httpStatus).toBe(521);
    expect(result.software).toBeNull();
  });

  it("returns nulls when nothing is listening", async () => {
    const relay = await startHttp((_req, res) => res.end("{}"));
    const port = new URL(relay).port;
    await Promise.all(servers.splice(0).map((s) => new Promise<void>((r) => s.close(() => r()))));
    const result = await probeNip11(`ws://127.0.0.1:${port}`, { ...options, timeoutMs: 500 });
    expect(result.httpStatus).toBeNull();
    expect(result.authRequired).toBeNull();
  });

  it("times out instead of hanging forever", async () => {
    const relay = await startHttp(() => {
      // Never respond.
    });
    const started = Date.now();
    const result = await probeNip11(relay, { ...options, timeoutMs: 150 });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(result.httpStatus).toBeNull();
  });
});
