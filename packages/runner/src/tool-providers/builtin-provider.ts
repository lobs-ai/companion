/**
 * BuiltinProvider — wraps `@agentic/tools` `ALL_TOOLS` behind the
 * `ToolProvider` interface. Purely in-memory, nothing to start or stop.
 *
 * Accepts an optional entries override so consumers (and tests) can inject a
 * different built-in catalog or supplement it with memory/search tools.
 */

import type {
  ProviderState,
  ProviderToolEntry,
  ToolExecutionContext,
  ToolProvider,
} from "./types.js";

import type { ToolDefinition } from "@agentic/llm";

/** Minimal shape the provider needs from `@agentic/tools`. */
export interface BuiltinToolEntry {
  definition: {
    name: string;
    description: string;
    input_schema: Record<string, unknown>;
  };
  execute: (
    params: Record<string, unknown>,
    cwd: string,
  ) => Promise<{ output: string; isError?: boolean }>;
}

function coerceSchema(s: Record<string, unknown>): ToolDefinition["input_schema"] {
  if (s["type"] === "object") return s as ToolDefinition["input_schema"];
  return { type: "object", properties: {}, ...s } as ToolDefinition["input_schema"];
}

export class BuiltinProvider implements ToolProvider {
  readonly id = "builtin";
  state: ProviderState = "idle";

  private entries: BuiltinToolEntry[];

  constructor(entries: BuiltinToolEntry[]) {
    this.entries = entries;
  }

  async start(): Promise<void> {
    // Assert no built-in tool is using the reserved MCP prefix.
    for (const e of this.entries) {
      if (e.definition.name.startsWith("mcp__")) {
        throw new Error(
          `BuiltinProvider: tool "${e.definition.name}" uses the reserved "mcp__" prefix.`,
        );
      }
    }
    this.state = "ready";
  }

  async list(): Promise<ProviderToolEntry[]> {
    return this.entries.map((entry) => ({
      definition: {
        name: entry.definition.name,
        description: entry.definition.description,
        input_schema: coerceSchema(entry.definition.input_schema),
      },
      execute: async (
        params: Record<string, unknown>,
        ctx: ToolExecutionContext,
      ) => entry.execute(params, ctx.cwd),
    }));
  }

  async dispose(): Promise<void> {
    this.state = "stopped";
  }
}
