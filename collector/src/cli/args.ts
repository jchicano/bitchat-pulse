export interface ParsedArgs {
  command: string;
  flags: Record<string, string | boolean>;
}

/** Tiny argv parser: `--flag value`, `--flag=value`, `--bool`. No dependency. */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  const [command = "", ...rest] = argv;
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (token === undefined) continue;
    if (!token.startsWith("--")) continue;
    const body = token.slice(2);
    const eq = body.indexOf("=");
    if (eq >= 0) {
      flags[body.slice(0, eq)] = body.slice(eq + 1);
      continue;
    }
    const next = rest[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[body] = next;
      i += 1;
    } else {
      flags[body] = true;
    }
  }
  return { command, flags };
}

export function intFlag(flags: Record<string, string | boolean>, name: string): number | null {
  const value = flags[name];
  if (typeof value !== "string") return null;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) throw new Error(`--${name} expects an integer, got ${value}`);
  return parsed;
}

export function stringFlag(flags: Record<string, string | boolean>, name: string): string | null {
  const value = flags[name];
  return typeof value === "string" ? value : null;
}
