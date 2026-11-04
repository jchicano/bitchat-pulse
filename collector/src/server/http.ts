import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import type { Logger } from "../log.js";

/** Only these four files are public; anything else in the directory stays private. */
export const PUBLIC_FILES = ["meta.json", "status.json", "activity.json", "anomalies.json", "relays.geo.json"] as const;
const PUBLIC_SET: ReadonlySet<string> = new Set(PUBLIC_FILES);

export interface PublicServerOptions {
  publicDir: string;
  port: number;
  corsOrigin: string | null;
  cacheSeconds: number;
  health: () => { statusCode: 200 | 503; body: unknown } | Promise<{ statusCode: 200 | 503; body: unknown }>;
  log?: Logger;
}

function json(res: ServerResponse, statusCode: number, body: unknown, cacheSeconds: number | null): void {
  const payload = `${JSON.stringify(body)}\n`;
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Length", Buffer.byteLength(payload));
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", cacheSeconds === null ? "no-store" : `public, max-age=${cacheSeconds}`);
  res.end(payload);
}

function applyCors(res: ServerResponse, origin: string | null): void {
  if (!origin) return;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
}

/** Read-only HTTP surface: /healthz and the four public JSON files. */
export function createPublicServer(options: PublicServerOptions): Server {
  return createServer((req, res) => {
    void handle(req, res, options).catch((error: unknown) => {
      options.log?.error("http handler failed", { error: String(error) });
      if (!res.headersSent) json(res, 500, { error: "internal_error" }, null);
      else res.end();
    });
  });
}

async function handle(req: IncomingMessage, res: ServerResponse, options: PublicServerOptions): Promise<void> {
  const method = req.method ?? "GET";
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;
  const cors = options.corsOrigin;

  if (method === "OPTIONS") {
    if (!cors) {
      res.statusCode = 405;
      res.setHeader("Allow", "GET, HEAD");
      res.end();
      return;
    }
    res.statusCode = 204;
    applyCors(res, cors);
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Accept, Content-Type");
    res.setHeader("Access-Control-Max-Age", "600");
    res.end();
    return;
  }

  if (method !== "GET" && method !== "HEAD") {
    res.statusCode = 405;
    res.setHeader("Allow", cors ? "GET, HEAD, OPTIONS" : "GET, HEAD");
    res.end();
    return;
  }

  applyCors(res, cors);

  if (path === "/healthz") {
    const health = await options.health();
    if (method === "HEAD") {
      res.statusCode = health.statusCode;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end();
      return;
    }
    json(res, health.statusCode, health.body, null);
    return;
  }

  const match = /^\/data\/([^/]+)$/.exec(path);
  if (match) {
    const file = match[1] ?? "";
    if (!PUBLIC_SET.has(file)) {
      json(res, 404, { error: "not_found" }, 0);
      return;
    }
    let body: Buffer;
    try {
      body = await readFile(join(options.publicDir, file));
    } catch {
      json(res, 404, { error: "not_found" }, 0);
      return;
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Length", body.byteLength);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", `public, max-age=${options.cacheSeconds}`);
    if (method === "HEAD") {
      res.end();
      return;
    }
    res.end(body);
    return;
  }

  json(res, 404, { error: "not_found" }, 0);
}

export async function startPublicServer(
  options: PublicServerOptions,
  host = "0.0.0.0",
): Promise<{ server: Server; port: number }> {
  const server = createPublicServer(options);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, host, () => resolve());
  });
  const address = server.address();
  const port = address !== null && typeof address === "object" ? address.port : options.port;
  return { server, port };
}
