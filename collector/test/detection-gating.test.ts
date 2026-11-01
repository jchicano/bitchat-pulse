import { describe, expect, it } from "vitest";
import { evaluateGating, type ContributorHealth } from "../src/detection/gating.js";

function contributors(...statuses: (string | string[] | null)[]): ContributorHealth[] {
  return statuses.map((status, i) => ({
    relay: `wss://relay${i}`,
    statuses: (status === null ? [] : Array.isArray(status) ? status : [status]) as ContributorHealth["statuses"],
  }));
}

describe("evaluateGating", () => {
  it("is conclusive when every contributor is OK", () => {
    expect(evaluateGating(contributors("OK", "OK"))).toEqual({ conclusive: true, reason: "ok" });
  });

  it("gates on DOWN, DEGRADADO and SILENCIOSO", () => {
    for (const status of ["DOWN", "DEGRADADO", "SILENCIOSO"]) {
      const result = evaluateGating(contributors("OK", status));
      expect(result.conclusive).toBe(false);
      expect(result.reason).toContain(`health:${status}:wss://relay1`);
    }
  });

  it("gates when the relay failed at any point and then recovered", () => {
    const result = evaluateGating(contributors(["OK", "DOWN", "OK"]));
    expect(result.conclusive).toBe(false);
    expect(result.reason).toBe("health:DOWN:wss://relay0");
  });

  it("reports the worst status and counts the extra blockers", () => {
    const result = evaluateGating(contributors("DEGRADADO", "DOWN", "SILENCIOSO"));
    expect(result.conclusive).toBe(false);
    expect(result.reason).toBe("health:DOWN:wss://relay1 (+2)");
  });

  it("does not gate on INCOMPATIBLE, which cannot contribute legitimate events", () => {
    expect(evaluateGating(contributors("INCOMPATIBLE", "OK"))).toEqual({ conclusive: true, reason: "ok" });
  });

  it("does not gate on unknown health but surfaces it", () => {
    expect(evaluateGating(contributors("OK", null, null))).toEqual({
      conclusive: true,
      reason: "health_unknown:2",
    });
  });

  it("is conclusive with no contributors", () => {
    expect(evaluateGating([])).toEqual({ conclusive: true, reason: "ok" });
  });
});
