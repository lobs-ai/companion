/**
 * Minimal MCP client — JSON-RPC 2.0 over a transport.
 *
 * Implements just enough of the Model Context Protocol to list tools, call
 * them, handle `notifications/tools/list_changed`, and shut down cleanly.
 *
 * Stdio framing is newline-delimited JSON (per the MCP stdio transport spec);
 * SSE framing is HTTP event-stream with a sibling POST endpoint for requests.
 *
 * This is deliberately bespoke — the only features we need are a tiny subset
 * of the official SDK.
 */

import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";

// ── JSON-RPC types ───────────────────────────────────────────────────────────

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: number | string;
  method: string;
  params?: unknown;
}

export interface JsonRpcNotification {
  jsonrpc: "2.0";
  method: string;
  params?: unknown;
}

export interface JsonRpcSuccess {
  jsonrpc: "2.0";
  id: number | string;
  result: unknown;
}

export interface JsonRpcError {
  jsonrpc: "2.0";
  id: number | string | null;
  error: { code: number; message: string; data?: unknown };
}

export type JsonRpcMessage =
  | JsonRpcRequest
  | JsonRpcNotification
  | JsonRpcSuccess
  | JsonRpcError;

// ── Transport ────────────────────────────────────────────────────────────────

export interface Transport {
  send(msg: JsonRpcMessage): Promise<void>;
  /** Close the underlying connection. Subsequent `send` must throw. */
  close(): Promise<void>;
  on(event: "message", listener: (msg: JsonRpcMessage) => void): void;
  on(event: "close", listener: (reason?: Error) => void): void;
}

// ── Stdio transport ──────────────────────────────────────────────────────────

export class StdioTransport extends EventEmitter implements Transport {
  private child: ChildProcess;
  private buffer = "";
  private stderrRing: string[] = [];
  private closed = false;

  constructor(opts: {
    command: string;
    args?: string[];
    env?: Record<string, string>;
    cwd?: string;
  }) {
    super();
    this.child = spawn(opts.command, opts.args ?? [], {
      env: { ...process.env, ...opts.env },
      cwd: opts.cwd,
      stdio: ["pipe", "pipe", "pipe"],
    });

    this.child.stdout?.setEncoding("utf-8");
    this.child.stdout?.on("data", (chunk: string) => this.onData(chunk));
    this.child.stderr?.setEncoding("utf-8");
    this.child.stderr?.on("data", (chunk: string) => {
      this.stderrRing.push(chunk);
      if (this.stderrRing.length > 100) this.stderrRing.shift();
    });

    const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
      if (this.closed) return;
      this.closed = true;
      const reason =
        code === 0
          ? undefined
          : new Error(
              `mcp child exited (code=${code}, signal=${signal}) stderr: ${this.stderrTail()}`,
            );
      this.emit("close", reason);
    };
    this.child.on("exit", onExit);
    this.child.on("error", (err) => {
      if (this.closed) return;
      this.closed = true;
      this.emit("close", err);
    });
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    for (;;) {
      const nl = this.buffer.indexOf("\n");
      if (nl < 0) break;
      const line = this.buffer.slice(0, nl).trim();
      this.buffer = this.buffer.slice(nl + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line) as JsonRpcMessage;
        this.emit("message", msg);
      } catch {
        // malformed line — skip
      }
    }
  }

  stderrTail(): string {
    return this.stderrRing.join("").slice(-500);
  }

  async send(msg: JsonRpcMessage): Promise<void> {
    if (this.closed) throw new Error("transport closed");
    const line = JSON.stringify(msg) + "\n";
    await new Promise<void>((res, rej) => {
      this.child.stdin?.write(line, (err) => (err ? rej(err) : res()));
    });
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    try {
      this.child.stdin?.end();
    } catch {}
    // caller handles SIGTERM/SIGKILL timing
  }

  get pid(): number | undefined {
    return this.child.pid;
  }

  terminate(signal: NodeJS.Signals = "SIGTERM"): void {
    try {
      this.child.kill(signal);
    } catch {}
  }
}

// ── SSE transport ────────────────────────────────────────────────────────────

/**
 * Minimal SSE-based MCP transport.
 *
 * Opens an EventSource-style GET to `url` for server→client messages. The
 * server's first `endpoint` event advertises the POST URL for client→server
 * messages (per the MCP SSE transport spec).
 *
 * Uses global `fetch` (Node 18+); no extra deps.
 */
export class SseTransport extends EventEmitter implements Transport {
  private abortCtl = new AbortController();
  private postUrl: string | null = null;
  private closed = false;
  private endpointReady: Promise<void>;
  private signalEndpointReady!: () => void;

  constructor(
    private opts: {
      url: string;
      headers?: Record<string, string>;
    },
  ) {
    super();
    this.endpointReady = new Promise<void>((resolve) => {
      this.signalEndpointReady = resolve;
    });
    this.startStream().catch((err) => {
      if (this.closed) return;
      this.closed = true;
      this.emit("close", err instanceof Error ? err : new Error(String(err)));
    });
  }

  private async startStream(): Promise<void> {
    const res = await fetch(this.opts.url, {
      method: "GET",
      headers: {
        Accept: "text/event-stream",
        ...(this.opts.headers ?? {}),
      },
      signal: this.abortCtl.signal,
    });
    if (!res.ok || !res.body) {
      throw new Error(`SSE connect failed: ${res.status} ${res.statusText}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (!this.closed) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // Split on blank line = SSE event delimiter.
      let idx: number;
      while ((idx = buffer.indexOf("\n\n")) >= 0) {
        const rawEvent = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        this.handleEvent(rawEvent);
      }
    }
  }

  private handleEvent(raw: string): void {
    let event = "message";
    const dataLines: string[] = [];
    for (const line of raw.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    const data = dataLines.join("\n");
    if (!data) return;

    if (event === "endpoint") {
      // Some servers send a relative URL; resolve against the SSE URL.
      try {
        this.postUrl = new URL(data, this.opts.url).toString();
      } catch {
        this.postUrl = data;
      }
      this.signalEndpointReady();
      return;
    }

    try {
      const msg = JSON.parse(data) as JsonRpcMessage;
      this.emit("message", msg);
    } catch {
      // ignore malformed
    }
  }

  async send(msg: JsonRpcMessage): Promise<void> {
    if (this.closed) throw new Error("transport closed");
    await this.endpointReady;
    if (!this.postUrl) throw new Error("SSE endpoint not yet advertised");
    const res = await fetch(this.postUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(this.opts.headers ?? {}),
      },
      body: JSON.stringify(msg),
    });
    if (!res.ok && res.status !== 202) {
      throw new Error(`SSE POST failed: ${res.status} ${res.statusText}`);
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.abortCtl.abort();
  }
}

// ── MCP tool schema ──────────────────────────────────────────────────────────

export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpCallResult {
  content?: Array<{ type: string; text?: string; [k: string]: unknown }>;
  isError?: boolean;
}

// ── Client ───────────────────────────────────────────────────────────────────

const PROTOCOL_VERSION = "2024-11-05";

export interface McpClientOptions {
  clientName?: string;
  clientVersion?: string;
  handshakeTimeoutMs?: number;
  callTimeoutMs?: number;
}

export interface McpClientEvents {
  listChanged: () => void;
  closed: (reason?: Error) => void;
}

export class McpClient extends EventEmitter {
  private transport: Transport;
  private nextId = 1;
  private pending = new Map<
    number | string,
    { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout | null }
  >();
  private closed = false;
  private opts: Required<McpClientOptions>;

  constructor(transport: Transport, opts: McpClientOptions = {}) {
    super();
    this.transport = transport;
    this.opts = {
      clientName: opts.clientName ?? "lobs-companion",
      clientVersion: opts.clientVersion ?? "0.1.0",
      handshakeTimeoutMs: opts.handshakeTimeoutMs ?? 10_000,
      callTimeoutMs: opts.callTimeoutMs ?? 60_000,
    };

    transport.on("message", (msg) => this.onMessage(msg));
    transport.on("close", (err) => {
      if (this.closed) return;
      this.closed = true;
      for (const { reject, timer } of this.pending.values()) {
        if (timer) clearTimeout(timer);
        reject(err ?? new Error("transport closed"));
      }
      this.pending.clear();
      this.emit("closed", err);
    });
  }

  private onMessage(msg: JsonRpcMessage): void {
    if ("id" in msg && ("result" in msg || "error" in msg)) {
      const entry = this.pending.get(msg.id as number | string);
      if (!entry) return;
      this.pending.delete(msg.id as number | string);
      if (entry.timer) clearTimeout(entry.timer);
      if ("error" in msg) {
        entry.reject(new Error(msg.error.message || "rpc error"));
      } else {
        entry.resolve(msg.result);
      }
      return;
    }
    if ("method" in msg && !("id" in msg)) {
      // notification
      if (msg.method === "notifications/tools/list_changed") {
        this.emit("listChanged");
      }
      return;
    }
    if ("method" in msg && "id" in msg) {
      // Request from server — we don't expose any server-to-client methods yet.
      // Respond with method-not-found so the server doesn't hang.
      const response: JsonRpcError = {
        jsonrpc: "2.0",
        id: msg.id,
        error: { code: -32601, message: `unsupported method: ${msg.method}` },
      };
      void this.transport.send(response).catch(() => {});
    }
  }

  private request(method: string, params: unknown, timeoutMs: number): Promise<unknown> {
    if (this.closed) return Promise.reject(new Error("client closed"));
    const id = this.nextId++;
    const payload: JsonRpcRequest = { jsonrpc: "2.0", id, method, params };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        // Best-effort cancel notification.
        void this.transport
          .send({
            jsonrpc: "2.0",
            method: "notifications/cancelled",
            params: { requestId: id, reason: "timeout" },
          })
          .catch(() => {});
        reject(new Error(`mcp request "${method}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.transport.send(payload).catch((err) => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      });
    });
  }

  private notify(method: string, params?: unknown): Promise<void> {
    return this.transport.send({ jsonrpc: "2.0", method, params });
  }

  async initialize(): Promise<void> {
    await this.request(
      "initialize",
      {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: this.opts.clientName, version: this.opts.clientVersion },
      },
      this.opts.handshakeTimeoutMs,
    );
    await this.notify("notifications/initialized").catch(() => {});
  }

  async listTools(): Promise<McpTool[]> {
    const result = (await this.request("tools/list", {}, this.opts.callTimeoutMs)) as
      | { tools?: McpTool[] }
      | undefined;
    return result?.tools ?? [];
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    options: { signal?: AbortSignal; timeoutMs?: number } = {},
  ): Promise<McpCallResult> {
    const timeoutMs = options.timeoutMs ?? this.opts.callTimeoutMs;
    const id = this.nextId++;
    const payload: JsonRpcRequest = {
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name, arguments: args },
    };

    return new Promise<McpCallResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        void this.transport
          .send({
            jsonrpc: "2.0",
            method: "notifications/cancelled",
            params: { requestId: id, reason: "timeout" },
          })
          .catch(() => {});
        reject(new Error(`mcp tools/call "${name}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      const onAbort = () => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        clearTimeout(timer);
        void this.transport
          .send({
            jsonrpc: "2.0",
            method: "notifications/cancelled",
            params: { requestId: id, reason: "aborted" },
          })
          .catch(() => {});
        reject(new Error("aborted"));
      };
      options.signal?.addEventListener("abort", onAbort, { once: true });

      this.pending.set(id, {
        resolve: (v) => {
          options.signal?.removeEventListener("abort", onAbort);
          resolve((v ?? {}) as McpCallResult);
        },
        reject: (e) => {
          options.signal?.removeEventListener("abort", onAbort);
          reject(e);
        },
        timer,
      });
      this.transport.send(payload).catch((err) => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      });
    });
  }

  async shutdown(): Promise<void> {
    if (this.closed) return;
    // MCP shutdown is a notification; ignore errors.
    await this.notify("shutdown").catch(() => {});
    this.closed = true;
    await this.transport.close().catch(() => {});
  }

  get isClosed(): boolean {
    return this.closed;
  }
}
