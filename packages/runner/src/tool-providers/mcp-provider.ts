/**
 * McpProvider — one per configured MCP server.
 *
 * Owns an `McpClient` + transport, handles handshake, tool listing, call
 * routing, auto-restart on crash with exponential backoff, and deferred
 * `list_changed` delivery (applied at turn boundaries by the aggregator).
 *
 * Failure handling (spec §6):
 *   - Spawn / handshake errors → state="failed", tools absent, runtime continues.
 *   - Mid-session crash → auto-restart once per backoff step: 1s, 5s, 30s.
 *   - Call timeout → return `isError: true`, server stays up.
 */

import {
  McpClient,
  StdioTransport,
  SseTransport,
  type Transport,
  type McpTool,
} from "./mcp-client.js";
import type {
  McpServerConfig,
  McpStdioServerConfig,
  McpSseServerConfig,
} from "./config.js";
import { namespacedToolName, sanitizeNamePart } from "./config.js";
import type {
  ProviderState,
  ProviderToolEntry,
  ToolExecutionContext,
  ToolProvider,
} from "./types.js";
import type { ToolDefinition } from "@agentic/llm";

const RESTART_BACKOFF_MS = [1_000, 5_000, 30_000];

export interface McpProviderOptions {
  serverName: string;
  config: McpServerConfig;
  /** Called when the provider transitions state (diagnostics). */
  onEvent?: (ev: {
    type: "started" | "failed" | "crashed" | "list_changed" | "stopped";
    serverName: string;
    detail?: string;
  }) => void;
  /** Override transport factory (used by tests). */
  createTransport?: (config: McpServerConfig) => Transport;
  /** Override clock for backoff (used by tests). */
  wait?: (ms: number) => Promise<void>;
}

export class McpProvider implements ToolProvider {
  readonly id: string;
  state: ProviderState = "idle";

  private client: McpClient | null = null;
  private transport: Transport | null = null;
  private cachedTools: McpTool[] = [];
  private pendingListChanged = false;
  private restartAttempts = 0;
  private disposing = false;
  private startPromise: Promise<void> | null = null;

  constructor(private readonly opts: McpProviderOptions) {
    this.id = `mcp:${sanitizeNamePart(opts.serverName)}`;
  }

  get serverName(): string {
    return this.opts.serverName;
  }

  /** Peek at the pending flag without clearing it. */
  peekPendingListChanged(): boolean {
    return this.pendingListChanged;
  }

  /**
   * Returns whether a `list_changed` notification has been received since the
   * last `consumePendingListChanged()` call, and clears the flag. The
   * aggregator clears via `refresh()` at turn boundaries (spec §6).
   */
  consumePendingListChanged(): boolean {
    const had = this.pendingListChanged;
    this.pendingListChanged = false;
    return had;
  }

  async start(): Promise<void> {
    if (this.state === "ready") return;
    if (this.startPromise) return this.startPromise;
    this.startPromise = this.doStart();
    try {
      await this.startPromise;
    } finally {
      this.startPromise = null;
    }
  }

  private async doStart(): Promise<void> {
    this.state = "starting";
    try {
      this.transport = this.makeTransport();
      const handshakeTimeoutMs = this.opts.config.handshakeTimeoutMs ?? 10_000;
      const callTimeoutMs = this.opts.config.callTimeoutMs ?? 60_000;
      this.client = new McpClient(this.transport, {
        handshakeTimeoutMs,
        callTimeoutMs,
      });
      this.client.on("listChanged", () => {
        this.pendingListChanged = true;
        this.opts.onEvent?.({ type: "list_changed", serverName: this.opts.serverName });
      });
      this.client.on("closed", (err?: Error) => {
        if (this.disposing) return;
        this.state = "degraded";
        this.opts.onEvent?.({
          type: "crashed",
          serverName: this.opts.serverName,
          detail: err?.message,
        });
        void this.scheduleRestart();
      });

      await this.client.initialize();
      this.cachedTools = await this.client.listTools();
      this.state = "ready";
      this.restartAttempts = 0;
      this.opts.onEvent?.({ type: "started", serverName: this.opts.serverName });
    } catch (err) {
      this.state = "failed";
      this.opts.onEvent?.({
        type: "failed",
        serverName: this.opts.serverName,
        detail: err instanceof Error ? err.message : String(err),
      });
      await this.disposeClient();
    }
  }

  private makeTransport(): Transport {
    if (this.opts.createTransport) return this.opts.createTransport(this.opts.config);
    const cfg = this.opts.config;
    if (cfg.transport === "stdio") {
      const c = cfg as McpStdioServerConfig;
      return new StdioTransport({ command: c.command, args: c.args, env: c.env });
    }
    const c = cfg as McpSseServerConfig;
    return new SseTransport({ url: c.url, headers: c.headers });
  }

  private async scheduleRestart(): Promise<void> {
    if (this.disposing) return;
    const attempt = this.restartAttempts;
    if (attempt >= RESTART_BACKOFF_MS.length) {
      this.state = "failed";
      return;
    }
    const delay = RESTART_BACKOFF_MS[attempt];
    this.restartAttempts++;
    const wait = this.opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    await wait(delay);
    if (this.disposing) return;
    await this.disposeClient();
    await this.doStart();
  }

  private async disposeClient(): Promise<void> {
    const client = this.client;
    const transport = this.transport;
    this.client = null;
    this.transport = null;
    if (client && !client.isClosed) {
      await client.shutdown().catch(() => {});
    } else if (transport) {
      await transport.close().catch(() => {});
    }
  }

  async list(): Promise<ProviderToolEntry[]> {
    if (this.state !== "ready") return [];

    // If `list_changed` fired, refresh now — the aggregator defers applying
    // the change until the turn boundary (it calls `list()` at that point).
    if (this.pendingListChanged && this.client) {
      try {
        this.cachedTools = await this.client.listTools();
      } catch {
        // keep the old cache
      }
      this.pendingListChanged = false;
    }

    const allowed = this.opts.config.allowedTools;
    const entries: ProviderToolEntry[] = [];
    const seenNames = new Set<string>();
    let dupIdx = 0;

    for (const t of this.cachedTools) {
      if (!t.name) continue;
      if (allowed && allowed.length > 0 && !allowed.includes("*") && !allowed.includes(t.name)) {
        continue;
      }
      let namespaced = namespacedToolName(this.opts.serverName, t.name);
      if (seenNames.has(namespaced)) {
        namespaced = `${namespaced}__${++dupIdx}`;
      }
      seenNames.add(namespaced);
      const rawName = t.name;

      const rawSchema = t.inputSchema;
      const schema =
        rawSchema && typeof rawSchema === "object" && rawSchema["type"] === "object"
          ? (rawSchema as ToolDefinition["input_schema"])
          : ({ type: "object", properties: {} } as ToolDefinition["input_schema"]);

      const definition: ToolDefinition = {
        name: namespaced,
        description: t.description ?? `MCP tool from ${this.opts.serverName}`,
        input_schema: schema,
      };

      entries.push({
        definition,
        execute: async (params: Record<string, unknown>, ctx: ToolExecutionContext) => {
          if (!this.client || this.state !== "ready") {
            return { output: "mcp server unavailable", isError: true };
          }
          try {
            const result = await this.client.callTool(rawName, params, {
              signal: ctx.signal,
              timeoutMs: this.opts.config.callTimeoutMs,
            });
            const text = (result.content ?? [])
              .map((b) => (b.type === "text" ? (b.text ?? "") : JSON.stringify(b)))
              .join("\n");
            return { output: text, isError: result.isError === true };
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            return { output: msg, isError: true };
          }
        },
      });
    }

    return entries;
  }

  async dispose(): Promise<void> {
    this.disposing = true;
    const grace =
      (this.opts.config as McpStdioServerConfig).shutdownGraceMs ?? 3_000;
    await this.disposeClient();
    // For stdio, signal the child if still running.
    if (this.transport && "terminate" in this.transport) {
      (this.transport as unknown as { terminate: (s?: NodeJS.Signals) => void }).terminate(
        "SIGTERM",
      );
      setTimeout(() => {
        if (this.transport && "terminate" in this.transport) {
          (this.transport as unknown as { terminate: (s?: NodeJS.Signals) => void }).terminate(
            "SIGKILL",
          );
        }
      }, grace).unref?.();
    }
    this.state = "stopped";
    this.opts.onEvent?.({ type: "stopped", serverName: this.opts.serverName });
  }
}
