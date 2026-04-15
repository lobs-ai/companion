/**
 * Append-only JSONL audit log with rotation and secret redaction.
 *
 * Path:      ~/.lobs-companion/audit.log
 * Rotation:  when size >= 10 MB, rotate to audit.log.1 .. audit.log.5
 */

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
  unlinkSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { AuditEntry } from "./types.js";

export const DEFAULT_AUDIT_PATH = join(
  homedir(),
  ".lobs-companion",
  "audit.log",
);

export const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
export const DEFAULT_KEEP = 5;

/** Redact secrets in a string. Matches TOKEN=, PASSWORD= (any case) and Bearer tokens. */
export function redactString(s: string): string {
  return s
    .replace(/(TOKEN=)([^\s"']+)/gi, "$1[REDACTED]")
    .replace(/(PASSWORD=)([^\s"']+)/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)([A-Za-z0-9\-._~+/=]+)/g, "$1[REDACTED]");
}

/** Recursively redact secrets in any JSON-ish value. */
export function redactValue(v: unknown): unknown {
  if (typeof v === "string") return redactString(v);
  if (Array.isArray(v)) return v.map(redactValue);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k] = redactValue(val);
    }
    return out;
  }
  return v;
}

export interface AuditOptions {
  path?: string;
  maxBytes?: number;
  keep?: number;
}

/** Rotate `audit.log` → `audit.log.1` → ... → `audit.log.N`, dropping the oldest. */
export function rotate(path: string, keep: number): void {
  // Drop oldest.
  const oldest = `${path}.${keep}`;
  if (existsSync(oldest)) {
    try {
      unlinkSync(oldest);
    } catch {
      // ignore
    }
  }
  // Shift N-1 → N, N-2 → N-1, ...
  for (let i = keep - 1; i >= 1; i--) {
    const from = `${path}.${i}`;
    const to = `${path}.${i + 1}`;
    if (existsSync(from)) {
      try {
        renameSync(from, to);
      } catch {
        // ignore
      }
    }
  }
  // Current → .1
  if (existsSync(path)) {
    try {
      renameSync(path, `${path}.1`);
    } catch {
      // ignore
    }
  }
}

export class AuditLogger {
  private readonly path: string;
  private readonly maxBytes: number;
  private readonly keep: number;

  constructor(opts: AuditOptions = {}) {
    this.path = opts.path ?? DEFAULT_AUDIT_PATH;
    this.maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
    this.keep = opts.keep ?? DEFAULT_KEEP;
    mkdirSync(dirname(this.path), { recursive: true });
  }

  log(entry: AuditEntry): void {
    const redacted: AuditEntry = {
      ...entry,
      input: redactValue(entry.input) as Record<string, unknown>,
      inspection: {
        ...entry.inspection,
        commandPrefix: entry.inspection.commandPrefix
          ? redactString(entry.inspection.commandPrefix)
          : entry.inspection.commandPrefix,
      },
      reason: redactString(entry.reason),
    };
    const line = JSON.stringify(redacted) + "\n";

    // Rotate BEFORE write if needed.
    try {
      if (existsSync(this.path)) {
        const size = statSync(this.path).size;
        if (size + Buffer.byteLength(line) > this.maxBytes) {
          rotate(this.path, this.keep);
        }
      }
    } catch {
      // ignore
    }

    appendFileSync(this.path, line, "utf-8");
  }

  getPath(): string {
    return this.path;
  }
}
