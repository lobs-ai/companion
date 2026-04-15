/**
 * Tool registry aggregator.
 *
 * Holds an ordered list of `ToolProvider`s, merges their `list()` output into
 * a flat `Map<name, ProviderToolEntry>`, and routes `executeTool(name, ...)`
 * to the owning provider by prefix.
 *
 * The registry is the single seam the agent loop uses — see the legacy
 * re-exports from `tool-registry.ts` for the classic `registerTool` /
 * `getToolDefinitions` / `executeTool` API backed by this aggregator.
 *
 * `list_changed` handling (spec §6): calls to `refresh()` re-list all
 * providers; the agent loop invokes this at turn boundaries when any
 * McpProvider reports a pending change.
 */

import type { ToolDefinition } from "@agentic/llm";
import type { ToolProvider, ProviderToolEntry } from "./types.js";
import { parseNamespacedToolName } from "./config.js";
import { McpProvider } from "./mcp-provider.js";

export interface ToolRegistry {
  /** Start every provider (idempotent). */
  start(): Promise<void>;

  /** Flatten current tool entries (optionally filtered by the given names). */
  definitions(names?: string[]): ToolDefinition[];

  /** Re-list every provider — call at turn boundaries when any MCP
   *  provider reports a pending `list_changed`. */
  refresh(): Promise<void>;

  /** Returns true when any registered MCP provider has a pending
   *  `list_changed` notification. */
  hasPendingListChanged(): boolean;

  /** Execute a tool by name, routing to the owning provider. */
  execute(
    name: string,
    params: Record<string, unknown>,
    ctx: { cwd: string; toolUseId: string; signal?: AbortSignal },
  ): Promise<{ output: string; isError?: boolean }>;

  /** Register an ad-hoc tool without spinning up a full provider. */
  registerInline(entry: ProviderToolEntry): void;

  /** Tear down every provider. */
  dispose(): Promise<void>;

  /** All providers, in registration order. */
  readonly providers: ReadonlyArray<ToolProvider>;
}

export interface CreateToolRegistryOptions {
  providers: ToolProvider[];
}

/** Primary entry point used by host runtimes to assemble a registry. */
export function createToolRegistry(opts: CreateToolRegistryOptions): ToolRegistry {
  const providers = [...opts.providers];
  // `name → entry` cache, rebuilt on start() and refresh().
  let catalog = new Map<string, { provider: ToolProvider; entry: ProviderToolEntry }>();
  const inline = new Map<string, ProviderToolEntry>();

  async function rebuild(): Promise<void> {
    const next = new Map<string, { provider: ToolProvider; entry: ProviderToolEntry }>();
    for (const p of providers) {
      if (p instanceof McpProvider) p.consumePendingListChanged();
      let entries: ProviderToolEntry[] = [];
      try {
        entries = await p.list();
      } catch {
        entries = [];
      }
      for (const entry of entries) {
        const name = entry.definition.name;
        if (next.has(name)) continue; // first provider wins
        next.set(name, { provider: p, entry });
      }
    }
    catalog = next;
  }

  function findOwner(
    name: string,
  ): { provider: ToolProvider | null; entry: ProviderToolEntry | null } {
    const inlineEntry = inline.get(name);
    if (inlineEntry) return { provider: null, entry: inlineEntry };
    const hit = catalog.get(name);
    return hit ? { provider: hit.provider, entry: hit.entry } : { provider: null, entry: null };
  }

  return {
    get providers() {
      return providers;
    },

    async start() {
      for (const p of providers) {
        try {
          await p.start();
        } catch {
          // Providers are expected to catch and transition to "failed"
          // themselves; we still want the rest to start.
        }
      }
      await rebuild();
    },

    definitions(names) {
      const all: ToolDefinition[] = [];
      for (const [, v] of catalog) all.push(v.entry.definition);
      for (const v of inline.values()) all.push(v.definition);
      if (!names || names.length === 0) return all;
      const want = new Set(names);
      return all.filter((d) => want.has(d.name));
    },

    async refresh() {
      await rebuild();
    },

    hasPendingListChanged() {
      for (const p of providers) {
        if (p instanceof McpProvider && p.peekPendingListChanged()) return true;
      }
      return false;
    },

    async execute(name, params, ctx) {
      // Reserved-prefix guard: a non-mcp provider cannot serve `mcp__*` names.
      const parsed = parseNamespacedToolName(name);
      const { provider, entry } = findOwner(name);
      if (!entry) {
        return { output: `Unknown tool: ${name}`, isError: true };
      }
      if (parsed && provider && !(provider instanceof McpProvider)) {
        return {
          output: `Tool name "${name}" uses reserved mcp__ prefix but owner is not an MCP provider.`,
          isError: true,
        };
      }
      const signal = ctx.signal ?? new AbortController().signal;
      try {
        return await entry.execute(params, {
          cwd: ctx.cwd,
          toolUseId: ctx.toolUseId,
          signal,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { output: `Tool ${name} threw an error: ${msg}`, isError: true };
      }
    },

    registerInline(entry) {
      const name = entry.definition.name;
      if (name.startsWith("mcp__")) {
        throw new Error(
          `registerInline: tool "${name}" uses reserved mcp__ prefix.`,
        );
      }
      inline.set(name, entry);
    },

    async dispose() {
      for (const p of providers) {
        try {
          await p.dispose();
        } catch {}
      }
    },
  };
}
