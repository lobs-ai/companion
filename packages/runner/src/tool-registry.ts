/**
 * Tool registry — legacy in-memory API backed by the `ToolProvider`
 * aggregator.
 *
 * Host runtimes that want MCP / external providers should build a registry
 * via `createToolRegistry([...providers])` (see `./tool-providers/`) and
 * drive it directly. This module preserves the classic `registerTool` /
 * `getToolDefinitions` / `executeTool` surface used by the default agent
 * loop and by tests — both APIs operate on the same underlying instance.
 */

import type { ToolDefinition } from "@agentic/llm";
import type { ToolResult } from "./types.js";
import { createToolRegistry, type ToolRegistry } from "./tool-providers/registry.js";
import type { ProviderToolEntry } from "./tool-providers/types.js";

// ── Tool Entry ────────────────────────────────────────────────────────────────

export interface ToolExecuteOptions {
  signal?: AbortSignal;
  onProgress?: (chunk: string, stream?: "stdout" | "stderr" | "info") => void;
}

export interface ToolExecuteSideEffects {
  newCwd?: string;
  filesWritten?: string[];
  filesDeleted?: string[];
  filesEdited?: string[];
}

export interface ToolEntry {
  definition: ToolDefinition;
  execute: (
    params: Record<string, unknown>,
    cwd: string,
    options?: ToolExecuteOptions,
  ) => Promise<{
    output: string;
    isError?: boolean;
    sideEffects?: ToolExecuteSideEffects;
  }>;
}

// ── Default shared registry ──────────────────────────────────────────────────

let defaultRegistry: ToolRegistry | null = null;

function getDefault(): ToolRegistry {
  if (!defaultRegistry) defaultRegistry = createToolRegistry({ providers: [] });
  return defaultRegistry;
}

/**
 * Replace the module-global default registry. Host runtimes that assemble
 * their own provider set (MCP + builtin) should call this once during
 * startup so that legacy `executeTool(name, …)` routes through the same
 * aggregator as their task loop.
 */
export function setDefaultToolRegistry(registry: ToolRegistry): void {
  defaultRegistry = registry;
}

/** Expose the underlying registry (mostly for tests). */
export function getDefaultToolRegistry(): ToolRegistry {
  return getDefault();
}

// ── Legacy API ───────────────────────────────────────────────────────────────

/** Register a tool on the default registry as an inline entry. */
export function registerTool(name: string, entry: ToolEntry): void {
  const provEntry: ProviderToolEntry = {
    definition: { ...entry.definition, name },
    execute: (params, ctx) => entry.execute(params, ctx.cwd),
  };
  getDefault().registerInline(provEntry);
}

/**
 * Get tool definitions for the given tool names (or all registered tools).
 */
export function getToolDefinitions(names?: string[]): ToolDefinition[] {
  return getDefault().definitions(names);
}

/**
 * Execute a tool by name. Errors are captured and returned as error results
 * rather than thrown, so the agent loop can handle them gracefully.
 */
export async function executeTool(
  name: string,
  params: Record<string, unknown>,
  toolUseId: string,
  cwd: string,
  options?: ToolExecuteOptions,
): Promise<ToolResult & { sideEffects?: ToolExecuteSideEffects }> {
  const result = await getDefault().execute(name, params, {
    cwd,
    toolUseId,
    signal: options?.signal,
  });
  return {
    toolUseId,
    content: result.output,
    is_error: result.isError ?? false,
  };
}

/** Internal accessor for tests and adapters. */
export function getToolEntry(name: string): ToolEntry | undefined {
  const reg = getDefault();
  const defs = reg.definitions();
  const def = defs.find((d) => d.name === name);
  if (!def) return undefined;
  return {
    definition: def,
    execute: async (params, cwd, opts) => {
      const r = await reg.execute(name, params, { cwd, toolUseId: "", signal: opts?.signal });
      return { output: r.output, isError: r.isError };
    },
  };
}
