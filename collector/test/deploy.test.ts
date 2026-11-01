import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT, type AppConfig } from "../src/config.js";
import { resolveDeployConfig } from "../src/deploy.js";
import { testThresholds } from "./helpers.js";

function appConfig(dbPath = "/srv/pulse/data/pulse.db"): AppConfig {
  return { thresholds: testThresholds(), userAgent: "test", dbPath, configPath: "/srv/pulse/config.json" };
}

describe("resolveDeployConfig", () => {
  it("uses repo defaults when the environment is empty", () => {
    const deploy = resolveDeployConfig(appConfig(), {});
    expect(deploy).toEqual({
      publicDir: resolve(REPO_ROOT, "public-data"),
      backupDir: "/srv/pulse/data/backups",
      host: "0.0.0.0",
      port: 8080,
      corsOrigin: null,
    });
  });

  it("reads public dir, backup dir, host, port and CORS from the environment", () => {
    const deploy = resolveDeployConfig(appConfig(), {
      PULSE_PUBLIC_DIR: "/var/lib/pulse/public",
      PULSE_BACKUP_DIR: "relative-backups",
      PULSE_HOST: "127.0.0.1",
      PULSE_PORT: "9090",
      PULSE_CORS_ORIGIN: "https://pulse.example/",
    });
    expect(deploy.publicDir).toBe("/var/lib/pulse/public");
    expect(deploy.backupDir).toBe(resolve("relative-backups"));
    expect(deploy.host).toBe("127.0.0.1");
    expect(deploy.port).toBe(9090);
    expect(deploy.corsOrigin).toBe("https://pulse.example");
  });

  it("rejects invalid ports and wildcard/multi-origin CORS values", () => {
    expect(() => resolveDeployConfig(appConfig(), { PULSE_PORT: "abc" })).toThrow(/PULSE_PORT/);
    expect(() => resolveDeployConfig(appConfig(), { PULSE_PORT: "70000" })).toThrow(/PULSE_PORT/);
    expect(() => resolveDeployConfig(appConfig(), { PULSE_CORS_ORIGIN: "*" })).toThrow(/PULSE_CORS_ORIGIN/);
    expect(() =>
      resolveDeployConfig(appConfig(), { PULSE_CORS_ORIGIN: "https://a.example,https://b.example" }),
    ).toThrow(/PULSE_CORS_ORIGIN/);
    expect(() => resolveDeployConfig(appConfig(), { PULSE_CORS_ORIGIN: "https://a.example/path" })).toThrow(
      /PULSE_CORS_ORIGIN/,
    );
  });

  it("treats a blank value as absent", () => {
    const deploy = resolveDeployConfig(appConfig(), {
      PULSE_PUBLIC_DIR: "  ",
      PULSE_BACKUP_DIR: "",
      PULSE_PORT: "",
      PULSE_CORS_ORIGIN: " ",
      PULSE_HOST: "",
    });
    expect(deploy.publicDir).toBe(resolve(REPO_ROOT, "public-data"));
    expect(deploy.backupDir).toBe("/srv/pulse/data/backups");
    expect(deploy.port).toBe(8080);
    expect(deploy.corsOrigin).toBeNull();
    expect(deploy.host).toBe("0.0.0.0");
  });
});
