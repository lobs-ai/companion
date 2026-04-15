/**
 * ToolProvider — pluggable source of tools for the agent loop.
 *
 * A provider owns zero or more tools, each with a JSON-Schema definition and
 * an async executor that returns `{ output, isError? }`. The aggregator
 * (`tool-registry.ts`) merges providers together and routes calls by name.
 *
 * Two shipping implementations:
 *   - `BuiltinProvider` — wraps `@agentic/tools` `ALL_TOOLS`.
 *   - `McpProvider`     — one per configured MCP server (stdio or SSE).
 *
 * Custom providers can be added at runtime (e.g. first-party GitHub) by
 * implementing this interface and passing the instance to `createToolRegistry`.
 */

import type { ToolDefinition } from "@agentic/llm";

/** Context passed into a tool call. */
export interface ToolExecutionContext {
  /** Working directory for the tool. */
  cwd: string;
  /** The LLM-assigned tool_use id; providers may forward as request id. */
  toolUseId: string;
  /** Abort signal tied to the current turn — providers should cancel on abort. */
  signal: AbortSignal;
}

/** Unified tool entry exposed by a provider. */
export interface ProviderToolEntry {
  definition: ToolDefinition;
  execute: (
    params: Record<string, unknown>,
    ctx: ToolExecutionContext,
  ) => Promise<{ output: string; isError?: boolean }>;
}

/** Provider lifecycle state, mirroring spec §2. */
export type ProviderState =
  | "idle"
  | "starting"
  | "ready"
  | "degraded"
  | "failed"
  | "stopped";

/** A source of tools. Implementations must be idempotent on dispose. */
export interface ToolProvider {
  /** Stable identifier, e.g. "builtin" or "mcp:github". */
  readonly id: string;

  /** Current state, mostly for diagnostics. */
  readonly state: ProviderState;

  /**
   * Start the provider (spawn child process, open SSE, etc.) and perform
   * any handshake. Must be idempotent; subsequent calls resolve immediately.
   *
   * Implementations should never throw for routine startup failures —
   * set `state` to `"failed"` and return so the aggregator can continue
   * with the remaining providers.
   */
  start(): Promise<void>;

  /**
   * Enumerate the tools this provider currently exposes. MCP providers
   * re-fetch on `tools/list_changed`; the aggregator calls this once per
   * turn boundary.
   */
  list(): Promise<ProviderToolEntry[]>;

  /** Tear down any child processes / sockets. */
  dispose(): Promise<void>;
}
