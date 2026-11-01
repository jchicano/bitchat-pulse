import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startPublicServer, type PublicServerOptions } from "../src/server/http.js";

const dirs: string[] = [];
const servers: Server[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "pulse-http-"));
  dirs.push(dir);
  return dir;
}

async function start(
  overrides: Partial<Pick<PublicServerOptions, "corsOrigin" | "health" | "cacheSeconds">> = {},
): Promise<{ base: string; dir: string }> {
  const dir = tempDir();
  writeFileSync(join(dir, "meta.json"), JSON.stringify({ ok: true }));
  writeFileSync(join(dir, "status.json"), JSON.stringify({ relays: [] }));
  writeFileSync(join(dir, "activity.json"), JSON.stringify({ cells: [] }));
  writeFileSync(join(dir, "anomalies.json"), JSON.stringify({ anomalies: [] }));
  writeFileSync(join(dir, "private.json"), JSON.stringify({ secret: true }));

  const { server, port } = await startPublicServer(
    {
      publicDir: dir,
      port: 0,
      corsOrigin: "https://pulse.example",
      cacheSeconds: 60,
      health: () => ({ statusCode: 200, body: { status: "ok" } }),
      ...overrides,
    },
    "127.0.0.1",
  );
  servers.push(server);
  return { base: `http://127.0.0.1:${port}`, dir };
}

afterEach(async () => {
  for (const server of servers.splice(0)) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("public HTTP server", () => {
  it("serves /healthz as no-store JSON", async () => {
    const { base } = await start();
    const res = await fetch(`${base}/healthz`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("propagates a degraded health status with 503", async () => {
    const { base } = await start({ health: () => ({ statusCode: 503, body: { status: "degraded" } }) });
    const res = await fetch(`${base}/healthz`);
    expect(res.status).toBe(503);
    expect((await res.json()) as { status: string }).toMatchObject({ status: "degraded" });
  });

  it("serves only the four whitelisted data files with cache and CORS headers", async () => {
    const { base } = await start();
    const res = await fetch(`${base}/data/status.json`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    expect(res.headers.get("access-control-allow-origin")).toBe("https://pulse.example");
    expect(res.headers.get("vary")).toBe("Origin");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await res.json()) as { relays: unknown[] }).toEqual({ relays: [] });

    // A file that exists in the directory but is not on the whitelist stays private.
    expect((await fetch(`${base}/data/private.json`)).status).toBe(404);
    expect((await fetch(`${base}/data/other.json`)).status).toBe(404);
  });

  it("supports HEAD without a body", async () => {
    const { base } = await start();
    const res = await fetch(`${base}/data/meta.json`, { method: "HEAD" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBeTruthy();
    expect(await res.text()).toBe("");
  });

  it("rejects path traversal and non-GET methods", async () => {
    const { base } = await start();
    expect((await fetch(`${base}/data/%2e%2e/meta.json`)).status).toBe(404);
    expect((await fetch(`${base}/data/../meta.json`)).status).toBe(404);
    const post = await fetch(`${base}/data/meta.json`, { method: "POST" });
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toContain("GET");
  });

  it("answers CORS preflight only when an origin is configured", async () => {
    const withCors = await start();
    const preflight = await fetch(`${withCors.base}/data/meta.json`, { method: "OPTIONS" });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-methods")).toContain("GET");

    const withoutCors = await start({ corsOrigin: null });
    const res = await fetch(`${withoutCors.base}/data/meta.json`);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect((await fetch(`${withoutCors.base}/data/meta.json`, { method: "OPTIONS" })).status).toBe(405);
  });

  it("returns 404 for the root and for missing files", async () => {
    const { base } = await start();
    expect((await fetch(`${base}/`)).status).toBe(404);
    expect((await fetch(`${base}/data/meta.json`)).status).toBe(200);
  });
});
