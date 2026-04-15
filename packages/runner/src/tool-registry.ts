/**
 * Tool registry — maps tool names to definitions and executors.
 *
 * This is a minimal registry that delegates to the @agentic/tools package
 * when available, or falls back to a no-op. It provides the seam between
 * the runner loop and any tool implementation layer.
 *
 * In production lobs-core usage the toolExecutor field on AgentSpec is
 * used instead, so this registry serves as the default fallback.
 */

import type { ToolDefinition } from "@agentic/llm";
import type { ToolResult } from "./types.js";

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

// ── Registry ──────────────────────────────────────────────────────────────────

const tools = new Map<string, ToolEntry>();

/**
 * Register a tool implementation.
 */
export function registerTool(name: string, entry: ToolEntry): void {
  tools.set(name, entry);
}

/**
 * Get tool definitions for the given tool names (or all registered tools).
 */
export function getToolDefinitions(names?: string[]): ToolDefinition[] {
  if (!names || names.length === 0) {
    return Array.from(tools.values()).map((t) => t.definition);
  }
  const defs: ToolDefinition[] = [];
  for (const name of names) {
    const entry = tools.get(name);
    if (entry) defs.push(entry.definition);
  }
  return defs;
}

/**
 * Execute a tool by name.
 *
 * Returns a ToolResult. Errors are captured and returned as error results
 * rather than thrown, so the agent loop can handle them gracefully.
 */
export async function executeTool(
  name: string,
  params: Record<string, unknown>,
  toolUseId: string,
  cwd: string,
  options?: ToolExecuteOptions,
): Promise<ToolResult & { sideEffects?: ToolExecuteSideEffects }> {
  const entry = tools.get(name);

  if (!entry) {
    return {
      toolUseId,
      content: `Unknown tool: ${name}`,
      is_error: true,
    };
  }

  try {
    const result = await entry.execute(params, cwd, options);
    return {
      toolUseId,
      content: result.output,
      is_error: result.isError ?? false,
      sideEffects: result.sideEffects,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      toolUseId,
      content: `Tool ${name} threw an error: ${msg}`,
      is_error: true,
    };
  }
}

/** Internal accessor for tests and adapters. */
export function getToolEntry(name: string): ToolEntry | undefined {
  return tools.get(name);
}
