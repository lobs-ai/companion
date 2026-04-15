/**
 * @agentic/tools — standalone tool implementations for AI agents.
 *
 * Each tool exports:
 *   - A `*ToolDefinition` (Anthropic-compatible tool spec)
 *   - A `*Tool(params, cwd)` raw executor function
 *
 * `ALL_TOOLS` exposes the unified `ToolEntry { definition, execute }` shape
 * used by the runner's `ToolProvider` abstraction.
 */

// ── Types ────────────────────────────────────────────────────────────────────
export type {
  ToolDefinition,
  ToolExecutorResult,
  ToolSideEffects,
  ToolExecutor,
  ToolEntry,
} from "./types.js";

// ── Utilities ────────────────────────────────────────────────────────────────
export { capOutput } from "./output-cap.js";
export { resolveToCwd } from "./path-utils.js";

// ── Read snapshot helpers ─────────────────────────────────────────────────────
export {
  createReadSnapshot,
  hasRecentlyReadFile,
  updateReadSnapshot,
  getReadSnapshot,
} from "./read.js";

// ── Tools ────────────────────────────────────────────────────────────────────
export { readToolDefinition, readTool, readToolPolicy } from "./read.js";
export { writeToolDefinition, writeTool, writeToolPolicy } from "./write.js";
export { editToolDefinition, editTool, editToolPolicy } from "./edit.js";
export { execToolDefinition, execTool, execToolPolicy } from "./exec.js";
export { lsToolDefinition, lsTool, lsToolPolicy } from "./ls.js";
export { grepToolDefinition, grepTool, grepToolPolicy } from "./grep.js";
export { globToolDefinition, globTool, globToolPolicy } from "./glob.js";
export { findFilesToolDefinition, findFilesTool, findFilesToolPolicy } from "./find-files.js";
export { codeSearchToolDefinition, codeSearchTool, codeSearchToolPolicy } from "./code-search.js";

// ── Tool registry helpers ────────────────────────────────────────────────────
import type { ToolEntry, ToolExecutor, ToolExecutorResult } from "./types.js";
import { readToolDefinition, readTool, readToolPolicy } from "./read.js";
import { writeToolDefinition, writeTool, writeToolPolicy } from "./write.js";
import { editToolDefinition, editTool, editToolPolicy } from "./edit.js";
import { execToolDefinition, execTool, execToolPolicy } from "./exec.js";
import { lsToolDefinition, lsTool, lsToolPolicy } from "./ls.js";
import { grepToolDefinition, grepTool, grepToolPolicy } from "./grep.js";
import { globToolDefinition, globTool, globToolPolicy } from "./glob.js";
import { findFilesToolDefinition, findFilesTool, findFilesToolPolicy } from "./find-files.js";
import { codeSearchToolDefinition, codeSearchTool, codeSearchToolPolicy } from "./code-search.js";

/**
 * Normalize a raw `ToolExecutorResult` into the unified
 * `{ output, isError? }` shape used by the `ToolProvider` contract.
 */
export function normalizeToolResult(
  result: ToolExecutorResult,
): { output: string; isError?: boolean } {
  if (typeof result === "string") return { output: result };
  return { output: result.result };
}

function toEntry(
  definition: { name: string; description: string; input_schema: Record<string, unknown> },
  executor: ToolExecutor,
): ToolEntry {
  return {
    definition,
    execute: async (params, cwd) => {
      try {
        const raw = await executor(params, cwd);
        return normalizeToolResult(raw);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { output: msg, isError: true };
      }
    },
  };
}

/**
 * All built-in tool entries as a flat array.
 */
export const ALL_TOOLS: ToolEntry[] = [
  toEntry(readToolDefinition, readTool),
  toEntry(writeToolDefinition, writeTool),
  toEntry(editToolDefinition, editTool),
  toEntry(execToolDefinition, execTool),
  toEntry(lsToolDefinition, lsTool),
  toEntry(grepToolDefinition, grepTool),
  toEntry(globToolDefinition, globTool),
  toEntry(findFilesToolDefinition, findFilesTool),
  toEntry(codeSearchToolDefinition, codeSearchTool),
];

/**
 * All tool definitions (for passing to the Anthropic API).
 */
export const ALL_TOOL_DEFINITIONS = ALL_TOOLS.map((t) => t.definition);

/**
 * All built-in tool policies, keyed by tool name.
 * Consumed by @agentic/permissions to build a PermissionChecker.
 */
export const ALL_TOOL_POLICIES: Record<string, { name: string; inspect: (input: Record<string, unknown>, cwd: string) => { effectivePaths?: string[]; commandPrefix?: string; category: "read" | "write" | "shell" | "network" | "delete" | "meta"; dangerLevel: "low" | "med" | "high" } }> = {
  read: readToolPolicy,
  write: writeToolPolicy,
  edit: editToolPolicy,
  exec: execToolPolicy,
  ls: lsToolPolicy,
  grep: grepToolPolicy,
  glob: globToolPolicy,
  find_files: findFilesToolPolicy,
  code_search: codeSearchToolPolicy,
};

/**
 * Raw executor lookup — preserved for legacy callers that want the
 * `ToolExecutorResult` shape (string | { result, sideEffects }).
 * Prefer `ALL_TOOLS[i].execute` for the unified `{ output, isError? }` shape.
 *
 * @throws If the tool name is not registered.
 */
export async function executeTool(
  name: string,
  params: Record<string, unknown>,
  cwd: string,
): Promise<ToolExecutorResult> {
  const rawExecutors: Record<string, ToolExecutor> = {
    [readToolDefinition.name]: readTool,
    [writeToolDefinition.name]: writeTool,
    [editToolDefinition.name]: editTool,
    [execToolDefinition.name]: execTool,
    [lsToolDefinition.name]: lsTool,
    [grepToolDefinition.name]: grepTool,
    [globToolDefinition.name]: globTool,
    [findFilesToolDefinition.name]: findFilesTool,
    [codeSearchToolDefinition.name]: codeSearchTool,
  };
  const raw = rawExecutors[name];
  if (!raw) throw new Error(`Unknown tool: ${name}`);
  return raw(params, cwd);
}
