import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { McpProvider } from "../mcp-provider.js";
import type { Transport, JsonRpcMessage } from "../mcp-client.js";

/**
 * In-memory fake MCP server — implements enough of the protocol for
 * provider-level tests: initialize, tools/list, tools/call, shutdown,
 * and optional list_changed notifications.
 */
class FakeMcpServer extends EventEmitter implements Transport {
  private tools: Array<{ name: string; description?: string; inputSchema?: Record<string, unknown> }> = [];
  private callImpl: (name: string, args: Record<string, unknown>) =>
    | { content: Array<{ type: string; text?: string }>; isError?: boolean }
    | Promise<{ content: Array<{ type: string; text?: string }>; isError?: boolean }> =
    () => ({ content: [{ type: "text", text: "ok" }] });
  closed = false;

  setTools(tools: typeof this.tools) {
    this.tools = tools;
  }
  onCall(fn: typeof this.callImpl) {
    this.callImpl = fn;
  }
  emitListChanged() {
    this.emitMessage({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
  }

  private emitMessage(msg: JsonRpcMessage) {
    queueMicrotask(() => this.emit("message", msg));
  }

  async send(msg: JsonRpcMessage): Promise<void> {
    if (this.closed) throw new Error("closed");
    if (!("id" in msg) || !("method" in msg)) return; // notification from client
    const { id, method } = msg;
    if (method === "initialize") {
      this.emitMessage({
        jsonrpc: "2.0",
        id,
        result: { protocolVersion: "2024-11-05", capabilities: { tools: {} } },
      });
      return;
    }
    if (method === "tools/list") {
      this.emitMessage({ jsonrpc: "2.0", id, result: { tools: this.tools } });
      return;
    }
    if (method === "tools/call") {
      const params = (msg as { params?: { name: string; arguments: Record<string, unknown> } }).params;
      const res = await this.callImpl(params!.name, params!.arguments ?? {});
      this.emitMessage({ jsonrpc: "2.0", id, result: res });
      return;
    }
    this.emitMessage({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `unknown: ${method}` },
    });
  }

  async close(): Promise<void> {
    this.closed = true;
    this.emit("close");
  }
}

function makeProvider(fake: FakeMcpServer, serverName = "fake") {
  return new McpProvider({
    serverName,
    config: { transport: "stdio", command: "noop" },
    createTransport: () => fake,
    wait: async () => {},
  });
}

test("McpProvider initializes and lists tools with namespaced names", async () => {
  const fake = new FakeMcpServer();
  fake.setTools([
    { name: "search", description: "Search", inputSchema: { type: "object", properties: { q: { type: "string" } } } },
  ]);
  const provider = makeProvider(fake, "my-Server");
  await provider.start();
  assert.equal(provider.state, "ready");
  const entries = await provider.list();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].definition.name, "mcp__my_server__search");
  assert.equal(entries[0].definition.description, "Search");
  await provider.dispose();
});

test("McpProvider routes calls and maps result content", async () => {
  const fake = new FakeMcpServer();
  fake.setTools([{ name: "echo" }]);
  fake.onCall((name, args) => {
    assert.equal(name, "echo");
    return { content: [{ type: "text", text: `you said: ${args["msg"]}` }] };
  });
  const provider = makeProvider(fake);
  await provider.start();
  const [entry] = await provider.list();
  const ctl = new AbortController();
  const result = await entry.execute({ msg: "hi" }, { cwd: "/", toolUseId: "t1", signal: ctl.signal });
  assert.equal(result.output, "you said: hi");
  assert.equal(result.isError, false);
  await provider.dispose();
});

test("McpProvider surfaces isError from server", async () => {
  const fake = new FakeMcpServer();
  fake.setTools([{ name: "broken" }]);
  fake.onCall(() => ({ content: [{ type: "text", text: "bang" }], isError: true }));
  const provider = makeProvider(fake);
  await provider.start();
  const [entry] = await provider.list();
  const result = await entry.execute({}, { cwd: "/", toolUseId: "x", signal: new AbortController().signal });
  assert.equal(result.isError, true);
  assert.equal(result.output, "bang");
  await provider.dispose();
});

test("McpProvider tracks pending list_changed", async () => {
  const fake = new FakeMcpServer();
  fake.setTools([{ name: "a" }]);
  const provider = makeProvider(fake);
  await provider.start();
  assert.equal(provider.peekPendingListChanged(), false);
  fake.setTools([{ name: "a" }, { name: "b" }]);
  fake.emitListChanged();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(provider.peekPendingListChanged(), true);
  const entries = await provider.list();
  assert.equal(entries.length, 2);
  assert.equal(provider.peekPendingListChanged(), false);
  await provider.dispose();
});

test("McpProvider initialize failure transitions to failed", async () => {
  class BrokenTransport extends EventEmitter implements Transport {
    async send() {
      throw new Error("send failed");
    }
    async close() {}
  }
  const provider = new McpProvider({
    serverName: "broken",
    config: { transport: "stdio", command: "noop", handshakeTimeoutMs: 100 },
    createTransport: () => new BrokenTransport(),
    wait: async () => {},
  });
  await provider.start();
  assert.equal(provider.state, "failed");
  const entries = await provider.list();
  assert.equal(entries.length, 0);
});
