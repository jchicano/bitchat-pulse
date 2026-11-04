import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { EXPORT_FILES, type ExportPayloads } from "./payload.js";

/**
 * Writes JSON through a temporary file in the same directory and an atomic
 * rename. A reader either sees the previous complete file or the new complete
 * file, never a half-written one. The directory fsync is best-effort because
 * it is not supported on every platform.
 */
export function writeJsonAtomic(filePath: string, value: unknown): void {
  const dir = dirname(filePath);
  mkdirSync(dir, { recursive: true });
  const tmp = join(
    dir,
    `.${basename(filePath)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`,
  );
  const json = `${JSON.stringify(value, null, 2)}\n`;
  try {
    const fd = openSync(tmp, "w");
    try {
      writeFileSync(fd, json);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, filePath);
  } catch (error) {
    rmSync(tmp, { force: true });
    throw error;
  }
  // Durability of the rename itself; harmless if the platform rejects it.
  try {
    const dirFd = openSync(dir, "r");
    try {
      fsyncSync(dirFd);
    } finally {
      closeSync(dirFd);
    }
  } catch {
    // best effort
  }
}

/** Writes the public files. Returns the absolute paths written. */
export function writeExport(dir: string, payloads: ExportPayloads): string[] {
  const files: [string, unknown][] = [
    [EXPORT_FILES[0], payloads.meta],
    [EXPORT_FILES[1], payloads.status],
    [EXPORT_FILES[2], payloads.activity],
    [EXPORT_FILES[3], payloads.anomalies],
  ];
  if (payloads.relaysGeo) {
    files.push([EXPORT_FILES[4], payloads.relaysGeo]);
  }
  return files.map(([name, payload]) => {
    const filePath = join(dir, name);
    writeJsonAtomic(filePath, payload);
    return filePath;
  });
}
