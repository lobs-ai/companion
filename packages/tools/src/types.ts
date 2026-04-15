/**
 * Core types for @agentic/tools
 */

/** Anthropic-compatible tool definition */
export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

/** Result from a raw tool function — either a plain string or a structured result with optional side effects */
export type ToolExecutorResult =
  | string
  | { result: string; sideEffects?: ToolSideEffects };

/** Side effects a tool can communicate back to the runner */
export interface ToolSideEffects {
  /** New working directory after a `cd` or workdir change */
  newCwd?: string;
}

/** Raw function signature for a built-in tool. */
export type ToolExecutor = (
  params: Record<string, unknown>,
  cwd: string,
) => Promise<ToolExecutorResult>;

/**
 * Unified tool entry — matches the `ToolProvider.execute` contract.
 *
 * `execute` returns a normalized `{ output, isError? }` shape so that
 * built-in tools, MCP tools, and custom providers all share one interface.
 */
export interface ToolEntry {
  definition: ToolDefinition;
  execute: (
    params: Record<string, unknown>,
    cwd: string,
  ) => Promise<{ output: string; isError?: boolean }>;
}
