/**
 * MCP config loader — reads `~/.agent/config/mcp.json` (or $AGENT_CONFIG_DIR)
 * and expands `${env:FOO}` / `${secret:bar}` placeholders.
 *
 * Unknown placeholders invalidate the offending server; a warning is emitted
 * and the server is skipped (spec §3).
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";

// ── Types ────────────────────────────────────────────────────────────────────

export interface McpStdioServerConfig {
  transport: "stdio";
  command: string;
  args?: string[];
  env?: Record<string, string>;
  enabled?: boolean;
  handshakeTimeoutMs?: number;
  callTimeoutMs?: number;
  shutdownGraceMs?: number;
  allowedTools?: string[];
}

export interface McpSseServerConfig {
  transport: "sse";
  url: string;
  headers?: Record<string, string>;
  enabled?: boolean;
  handshakeTimeoutMs?: number;
  callTimeoutMs?: number;
  allowedTools?: string[];
}

export type McpServerConfig = McpStdioServerConfig | McpSseServerConfig;

export interface McpConfigFile {
  $schema?: string;
  servers?: Record<string, McpServerConfig>;
}

export interface LoadMcpConfigOptions {
  configDir?: string;
  silent?: boolean;
}

// ── Paths ────────────────────────────────────────────────────────────────────

const HOME = process.env.HOME ?? process.env.USERPROFILE ?? "";

function resolveConfigDir(configDir?: string): string {
  if (configDir) return configDir;
  if (process.env.AGENT_CONFIG_DIR) return process.env.AGENT_CONFIG_DIR;
  return resolve(HOME, ".agent", "config");
}

function resolveSecretsDir(configDir?: string): string {
  return join(resolveConfigDir(configDir), "secrets");
}

// ── Expansion ────────────────────────────────────────────────────────────────

const PLACEHOLDER_RE = /\$\{(env|secret):([^}]+)\}/g;

/**
 * Expand a single string. Returns `null` if any placeholder cannot be resolved.
 */
export function expandPlaceholders(
  value: string,
  opts: {
    env?: Record<string, string | undefined>;
    secretsDir?: string;
    onMissing?: (kind: "env" | "secret", key: string) => void;
  } = {},
): string | null {
  const env = opts.env ?? process.env;
  let ok = true;
  const out = value.replace(PLACEHOLDER_RE, (_match, kind: string, key: string) => {
    const trimmedKey = key.trim();
    if (kind === "env") {
      const v = env[trimmedKey];
      if (v === undefined) {
        ok = false;
        opts.onMissing?.("env", trimmedKey);
        return "";
      }
      return v;
    }
    // secret
    const dir = opts.secretsDir ?? resolveSecretsDir();
    const path = join(dir, trimmedKey);
    if (!existsSync(path)) {
      ok = false;
      opts.onMissing?.("secret", trimmedKey);
      return "";
    }
    try {
      return readFileSync(path, "utf-8").trim();
    } catch {
      ok = false;
      opts.onMissing?.("secret", trimmedKey);
      return "";
    }
  });
  return ok ? out : null;
}

/**
 * Recursively expand placeholders inside a server config. Returns `null` if
 * any placeholder fails to resolve.
 */
export function expandServerConfig<T extends McpServerConfig>(
  cfg: T,
  opts: {
    env?: Record<string, string | undefined>;
    secretsDir?: string;
    onMissing?: (kind: "env" | "secret", key: string) => void;
  } = {},
): T | null {
  let failed = false;
  const expandValue = (v: unknown): unknown => {
    if (typeof v === "string") {
      const expanded = expandPlaceholders(v, opts);
      if (expanded === null) {
        failed = true;
        return v;
      }
      return expanded;
    }
    if (Array.isArray(v)) return v.map(expandValue);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v)) out[k] = expandValue(val);
      return out;
    }
    return v;
  };
  const result = expandValue(cfg) as T;
  return failed ? null : result;
}

// ── Loader ───────────────────────────────────────────────────────────────────

export interface LoadedMcpConfig {
  /** Server key → fully-expanded, enabled config. */
  servers: Record<string, McpServerConfig>;
  /** Warnings collected during load (missing env/secret, bad shape). */
  warnings: string[];
}

/**
 * Load and validate `mcp.json` from the config dir. Unknown placeholders
 * cause the server to be skipped with a warning.
 */
export function loadMcpConfig(opts: LoadMcpConfigOptions = {}): LoadedMcpConfig {
  const path = resolve(resolveConfigDir(opts.configDir), "mcp.json");
  const warnings: string[] = [];
  if (!existsSync(path)) return { servers: {}, warnings };

  let parsed: McpConfigFile;
  try {
    parsed = JSON.parse(readFileSync(path, "utf-8")) as McpConfigFile;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    warnings.push(`mcp.json parse error: ${msg}`);
    return { servers: {}, warnings };
  }

  const secretsDir = resolveSecretsDir(opts.configDir);
  const out: Record<string, McpServerConfig> = {};

  for (const [name, raw] of Object.entries(parsed.servers ?? {})) {
    if (raw.enabled === false) continue;
    if (raw.transport !== "stdio" && raw.transport !== "sse") {
      warnings.push(`server "${name}": unknown transport "${(raw as { transport: string }).transport}" — skipped`);
      continue;
    }
    const expanded = expandServerConfig(raw, {
      secretsDir,
      onMissing: (kind, key) => {
        warnings.push(`server "${name}": unresolved \${${kind}:${key}} — skipped`);
      },
    });
    if (expanded === null) continue;
    out[name] = expanded;
  }

  return { servers: out, warnings };
}

// ── Namespacing helpers ──────────────────────────────────────────────────────

const NAME_SANITIZE = /[^a-z0-9]+/g;

/** Lowercase and map non-alphanumerics to `_`. Spec §4. */
export function sanitizeNamePart(s: string): string {
  return s.toLowerCase().replace(NAME_SANITIZE, "_").replace(/^_+|_+$/g, "");
}

/** Build the namespaced tool name `mcp__<server>__<tool>`. */
export function namespacedToolName(server: string, tool: string): string {
  return `mcp__${sanitizeNamePart(server)}__${sanitizeNamePart(tool)}`;
}

/** Split a namespaced name back into its parts. Returns null if non-MCP. */
export function parseNamespacedToolName(
  name: string,
): { server: string; tool: string } | null {
  if (!name.startsWith("mcp__")) return null;
  const rest = name.slice("mcp__".length);
  const idx = rest.indexOf("__");
  if (idx < 0) return null;
  return { server: rest.slice(0, idx), tool: rest.slice(idx + 2) };
}
