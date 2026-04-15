/**
 * @agentic/tools — standalone tool implementations for AI agents.
 *
 * Each tool exports:
 *   - A `*ToolDefinition` (Anthropic-compatible tool spec)
 *   - An `*Tool(params, cwd)` executor function
 *
 * Usage:
 *   import { readTool, readToolDefinition } from "@agentic/tools";
 *   const result = await readTool({ file_path: "/some/file.ts" }, process.cwd());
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
import type { ToolEntry } from "./types.js";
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
 * All built-in tool entries as a flat array.
 * Useful for registering them all with an agent runner.
 */
export const ALL_TOOLS: ToolEntry[] = [
  { definition: readToolDefinition, executor: readTool },
  { definition: writeToolDefinition, executor: writeTool },
  { definition: editToolDefinition, executor: editTool },
  { definition: execToolDefinition, executor: execTool },
  { definition: lsToolDefinition, executor: lsTool },
  { definition: grepToolDefinition, executor: grepTool },
  { definition: globToolDefinition, executor: globTool },
  { definition: findFilesToolDefinition, executor: findFilesTool },
  { definition: codeSearchToolDefinition, executor: codeSearchTool },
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
 * Execute a tool by name.
 *
 * @param name   Tool name (e.g. "read", "exec")
 * @param params Tool parameters
 * @param cwd    Working directory for the tool
 * @returns      Tool result string or structured result with side effects
 * @throws       If the tool name is not found
 */
export async function executeTool(
  name: string,
  params: Record<string, unknown>,
  cwd: string,
) {
  const entry = ALL_TOOLS.find((t) => t.definition.name === name);
  if (!entry) throw new Error(`Unknown tool: ${name}`);
  return entry.executor(params, cwd);
}
