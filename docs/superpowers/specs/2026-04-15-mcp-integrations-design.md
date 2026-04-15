# MCP + External Integrations Design Spec

**Date:** 2026-04-15
**Status:** Draft
**Scope:** Pluggable tool providers for the Lobs Companion agent runtime

## 1. Current tool-registry architecture

Verified from `packages/runner/src/tool-registry.ts` and `packages/tools/src/index.ts`:

- `tool-registry.ts` holds a module-level `Map<string, ToolEntry>` where `ToolEntry = { definition: ToolDefinition, execute: (params, cwd) => Promise<{output, isError?}> }`. It exposes `registerTool`, `getToolDefinitions`, `executeTool`. It is a passive fallback — the runner loop can also dispatch through an `AgentSpec.toolExecutor` seam.
- `@agentic/tools` exports `ALL_TOOLS` (read, write, edit, exec, ls, grep, glob, find-files, code-search) as `{ definition, executor }` pairs plus a direct `executeTool(name, params, cwd)` that linearly scans `ALL_TOOLS`. Registration into the runner's registry is today an ad-hoc loop at boot.
- Config loads through `packages/config/src/loader.ts`: `getConfigDir()` resolves `configDir` arg → `AGENT_CONFIG_DIR` → `~/.agent/config`. A generic `loadConfigFile<T>(filename)` reads JSON from that dir. (README mentions `~/.lobs-companion/` — in practice users set `AGENT_CONFIG_DIR` to that path.)

Key gap: there is no abstraction for *where* a tool comes from. Built-ins are hardcoded. Adding MCP requires a provider layer.

## 2. MCP server lifecycle

Follow the MCP spec (JSON-RPC 2.0 over stdio or SSE). Each configured server moves through:

1. **Spawn.** For `stdio` servers, `child_process.spawn(command, args, { env, stdio: ['pipe','pipe','pipe'] })`. For `sse` servers, open an HTTP connection to the URL. Each server owns one `MCPClient` instance that frames JSON-RPC messages (`Content-Length` headers on stdio, SSE events over HTTP).
2. **Initialize handshake.** Send `initialize` with our `clientInfo` (`{name:"lobs-companion", version}`) and `capabilities:{tools:{}}`. Await server response with `serverInfo` + `capabilities`. Send `notifications/initialized`.
3. **List tools.** Call `tools/list`; cache `{name, description, inputSchema}[]`. Transform each into our `ToolDefinition`. Re-list on `notifications/tools/list_changed`.
4. **Call tool.** `tools/call` with `{name, arguments}`. Map returned `content` array (text/image blocks) into `{output, isError}`.
5. **Shutdown.** On runner exit: `shutdown`, then `SIGTERM` (stdio) or close stream (sse); `SIGKILL` after a grace period.

## 3. Config schema

`$AGENT_CONFIG_DIR/mcp.json`:

```json
{
  "servers": {
    "github": {
      "enabled": true,
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "env": { "GITHUB_TOKEN": "${env:GITHUB_TOKEN}" },
      "startupTimeoutMs": 10000,
      "callTimeoutMs": 60000
    },
    "linear": {
      "enabled": false,
      "transport": "sse",
      "url": "https://mcp.linear.app/sse",
      "headers": { "Authorization": "Bearer ${env:LINEAR_TOKEN}" }
    }
  }
}
```

`${env:VAR}` interpolation at load time — secrets live in process env, not JSON. `enabled:false` skipped.

## 4. Tool namespacing

Every MCP tool is registered as `mcp__<server>__<tool>`. Prefix is applied in the provider adapter; stripped before forwarding `tools/call`. Built-ins keep bare names. Cross-server collisions impossible by construction; a built-in named `mcp__*` disallowed via startup assert.

## 5. Runtime: `ToolProvider` abstraction

New interface in `packages/runner/src/tool-providers/`:

```ts
interface ToolProvider {
  readonly id: string;                  // "builtin" | "mcp:github" | ...
  list(): Promise<ToolEntry[]>;
  health(): ProviderHealth;             // ready | starting | failed | disabled
  shutdown(): Promise<void>;
}
```

Two implementations:

- `BuiltinToolProvider` wraps `ALL_TOOLS`.
- `MCPToolProvider` wraps an `MCPClient`, produces `ToolEntry`s whose `execute` calls `tools/call` with a per-call timeout.

A `ToolRegistryBuilder` takes `ToolProvider[]`, awaits `list()` on each with a per-provider startup budget, merges into the `Map`. Hot path (`getToolDefinitions`/`executeTool`) unchanged; only registration rerouted.

## 6. Failure modes

- **Startup crash.** `list()` rejects → mark `failed`, proceed without it. Agent runs with remaining tools. Supervisor retries with exp backoff (1s base, 60s cap, 5 max).
- **Slow handshake.** `startupTimeoutMs` default 10s. Builder runs providers in parallel with `Promise.allSettled`.
- **Call timeout / hang.** `AbortSignal.timeout(callTimeoutMs)` default 60s. Send JSON-RPC `$/cancelRequest`, return error result, record a strike. After N strikes, mark unhealthy.
- **Mid-session crash.** Stdio `exit` → mark down, return errors for its tools, schedule restart.

Nothing about MCP throws into the agent loop — all failures become `{is_error: true}` tool results.

## 7. Beyond MCP: native integrations

**Recommendation: MCP-first, with a first-party escape hatch.** Default to MCP for any integration with a reasonable server. Reach for a first-party `ToolProvider` only when (a) no MCP server exists, (b) we need tight sharing with existing config/identity, or (c) per-call latency matters enough that child-process JSON-RPC is a real cost. The abstraction is identical either way; the decision is reversible.

## 8. Out of scope

- Approvals / permission prompts (spec #4).
- UI for managing servers — install, enable/disable, live logs. Future sub-spec.
- Resource/prompt MCP primitives (only `tools/*` in v1).
- OAuth flows for SSE (token-from-env only in v1).
