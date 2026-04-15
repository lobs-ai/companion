import { test } from "node:test";
import assert from "node:assert/strict";
import { createToolRegistry } from "../registry.js";
import { BuiltinProvider } from "../builtin-provider.js";
import type { ProviderToolEntry, ToolProvider, ProviderState } from "../types.js";
import type { ToolDefinition } from "@agentic/llm";

function fakeProvider(id: string, entries: ProviderToolEntry[]): ToolProvider {
  let state: ProviderState = "idle";
  return {
    id,
    get state() {
      return state;
    },
    async start() {
      state = "ready";
    },
    async list() {
      return entries;
    },
    async dispose() {
      state = "stopped";
    },
  };
}

function makeEntry(name: string, output: string): ProviderToolEntry {
  const def: ToolDefinition = {
    name,
    description: name,
    input_schema: { type: "object", properties: {} },
  };
  return {
    definition: def,
    execute: async () => ({ output }),
  };
}

test("registry merges providers and routes by name", async () => {
  const reg = createToolRegistry({
    providers: [
      fakeProvider("a", [makeEntry("alpha", "A")]),
      fakeProvider("b", [makeEntry("mcp__foo__bar", "B")]),
    ],
  });
  await reg.start();
  const defs = reg.definitions();
  assert.deepEqual(defs.map((d) => d.name).sort(), ["alpha", "mcp__foo__bar"]);

  const r1 = await reg.execute("alpha", {}, { cwd: "/", toolUseId: "t" });
  assert.equal(r1.output, "A");

  // Unknown tool returns isError
  const r2 = await reg.execute("nope", {}, { cwd: "/", toolUseId: "t" });
  assert.equal(r2.isError, true);
  assert.match(r2.output, /Unknown tool/);
});

test("registry rejects mcp__ prefix served by non-MCP provider", async () => {
  const reg = createToolRegistry({
    providers: [fakeProvider("a", [makeEntry("mcp__evil__x", "nope")])],
  });
  await reg.start();
  const r = await reg.execute("mcp__evil__x", {}, { cwd: "/", toolUseId: "t" });
  assert.equal(r.isError, true);
  assert.match(r.output, /reserved mcp__/);
});

test("BuiltinProvider rejects tools with mcp__ prefix", async () => {
  const p = new BuiltinProvider([
    {
      definition: { name: "mcp__bogus", description: "x", input_schema: {} },
      execute: async () => ({ output: "" }),
    },
  ]);
  await assert.rejects(() => p.start(), /reserved/);
});

test("registerInline path works through legacy seam", async () => {
  const reg = createToolRegistry({ providers: [] });
  await reg.start();
  reg.registerInline(makeEntry("ping", "pong"));
  const r = await reg.execute("ping", {}, { cwd: "/", toolUseId: "t" });
  assert.equal(r.output, "pong");
  assert.throws(() =>
    reg.registerInline({
      definition: { name: "mcp__x", description: "", input_schema: { type: "object" } },
      execute: async () => ({ output: "" }),
    }),
  );
});

test("refresh rebuilds catalog", async () => {
  let entries = [makeEntry("first", "1")];
  const p = fakeProvider("dyn", entries);
  const reg = createToolRegistry({ providers: [p] });
  await reg.start();
  assert.equal(reg.definitions().length, 1);

  // Swap the list behind the provider.
  (p as unknown as { list: () => Promise<ProviderToolEntry[]> }).list = async () => [
    makeEntry("first", "1"),
    makeEntry("second", "2"),
  ];
  await reg.refresh();
  assert.equal(reg.definitions().length, 2);
});
