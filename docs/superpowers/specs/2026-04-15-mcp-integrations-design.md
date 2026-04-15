# MCP + External Integrations — Design Spec

**Status:** Draft
**Date:** 2026-04-15
**Author:** rsymonds@umich.edu
**Scope:** Pluggable tool providers for Lobs Companion. Claude-Code-style MCP
server support with namespaced tools, living alongside built-in tools.

Out of scope: approval/permission prompts (covered by spec #4) and any UI for
managing MCP servers (settings screen is a follow-up).

---

## 1. Current state: `tool-registry.ts`

Today there are two parallel mechanisms:

- **`packages/runner/src/tool-registry.ts`** — a tiny in-memory `Map<string,
  ToolEntry>` with `registerTool`, `getToolDefinitions(names?)`, and
  `executeTool(name, params, toolUseId, cwd)`. Errors are captured and
  returned as `is_error: true` `ToolResult`s rather than thrown. Comment
  notes that production `lobs-core` usage goes through `AgentSpec.toolExecutor`
  instead, so this registry is the default fallback path.
- **`packages/tools/src/index.ts`** — ships nine built-ins (`read`, `write`,
  `edit`, `exec`, `ls`, `grep`, `glob`, `find-files`, `code-search`) as
  `ToolEntry { definition, executor }` objects plus a flat `ALL_TOOLS` array
  and a static `executeTool(name, params, cwd)` that throws on unknown name.

Two divergent `ToolEntry` shapes exist (`execute` vs `executor`). Unifying
them is a prerequisite for this design.

The config package (`packages/config/src/loader.ts`) already exposes
`getConfigDir()` which resolves `~/.lobs-companion/` and a generic
`loadConfigFile(filename)` helper. MCP config reuses this.

## 2. MCP server lifecycle

Each MCP server is a child process (or SSE client) owned by the runtime
for the duration of a task session. Transports follow the MCP spec:

- **stdio** — spawn `command` with `args` and `env`; JSON-RPC over
  stdin/stdout; stderr is captured into a ring buffer for diagnostics.
- **sse** — open an HTTP `EventSource` to `url` with optional `headers`;
  POST requests for `tools/call`.

Lifecycle phases:

1. **Spawn** — fork process or open SSE stream. Capture PID/handle.
2. **Initialize** — send `initialize` JSON-RPC with our `clientInfo`
   (`lobs-companion`, version) and `protocolVersion`. Wait up to
   `handshakeTimeoutMs` (default 10 s) for response. On timeout, kill and
   mark server `failed`.
3. **List tools** — call `tools/list`. Cache tool schemas keyed by
   `mcp__<server>__<tool>`. Re-list on `notifications/tools/list_changed`.
4. **Call** — on each tool invocation, send `tools/call` with the de-prefixed
   tool name. Apply per-call `callTimeoutMs` (default 60 s). Cancel via
   JSON-RPC `$/cancelRequest` if the outer turn is cancelled.
5. **Shutdown** — on runtime exit or config reload, send `shutdown`
   notification, close stdio, then `SIGTERM` after `shutdownGraceMs`
   (default 3 s), `SIGKILL` after grace.

State machine: `idle → starting → ready → degraded → failed → stopped`.

## 3. Config schema — `~/.lobs-companion/mcp.json`

Loaded via `loadConfigFile("mcp.json")`. Shape:

```jsonc
{
  "$schema": "https://lobs.dev/schemas/mcp.json",
  "servers": {
    "github": {
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "env": { "GITHUB_TOKEN": "${env:GITHUB_TOKEN}" },
      "enabled": true,
      "handshakeTimeoutMs": 10000,
      "callTimeoutMs": 60000,
      "allowedTools": ["*"]
    },
    "linear": {
      "transport": "sse",
      "url": "https://mcp.linear.app/sse",
      "headers": { "Authorization": "Bearer ${secret:linear_token}" },
      "enabled": true
    }
  }
}
```

`${env:FOO}` and `${secret:bar}` expand at load time from the process env
and from `~/.lobs-companion/secrets/` respectively (matching the existing
secrets dir conventions in `loader.ts`). Unknown placeholders make the
server config invalid and the server is skipped with a warning.

## 4. Namespacing — `mcp__<server>__<tool>`

All MCP-provided tools are exposed to the model with name
`mcp__<server>__<tool>`, mirroring Claude Code. Rules:

- `<server>` is the key in `servers`, lowercased, non-alphanumerics
  mapped to `_`.
- `<tool>` is the server-reported name verbatim, with the same mapping.
- Built-in tools keep their bare names (`read`, `exec`, …). The `mcp__`
  prefix is a reserved namespace — registering a built-in with that prefix
  is a startup error.
- On collision (two servers, same tool name) the namespace guarantees
  disambiguation. Within a single server, if the server itself reports
  duplicate names we suffix with `__<n>` and log a warning.

## 5. `ToolProvider` abstraction

Unify the existing split into a single interface:

```ts
interface ToolProvider {
  readonly id: string;           // "builtin" | "mcp:<server>"
  list(): Promise<ToolEntry[]>;  // { definition, execute }
  execute(
    name: string,
    params: Record<string, unknown>,
    ctx: { cwd: string; toolUseId: string; signal: AbortSignal },
  ): Promise<{ output: string; isError?: boolean }>;
  dispose(): Promise<void>;
}
```

Two implementations:

- **`BuiltinProvider`** — wraps `ALL_TOOLS` from `@agentic/tools`. `list()`
  returns them as-is. `execute` delegates to the existing executor.
- **`McpProvider`** — one per configured server. `list()` returns the
  namespaced entries from `tools/list`. `execute` strips the
  `mcp__<server>__` prefix and forwards as `tools/call`.

`tool-registry.ts` becomes an **aggregator**: it holds an ordered list of
providers, merges their `list()` output into the flat map, and routes
`executeTool(name, …)` to the owning provider by prefix. The AbortSignal
threads through so turn cancellation propagates into MCP RPCs. Built-in
`registerTool()` stays for tests/ad-hoc use but is implemented as a
synthetic in-memory provider.

## 6. Failure modes

| Failure | Behavior |
|---|---|
| Command not found on spawn | Server marked `failed`. Its tools absent from `list()`. Runtime continues. |
| Handshake exceeds `handshakeTimeoutMs` | Kill child. `failed`. Surfaced in session transcript as a system event. |
| Crash mid-session | Provider emits `providerLost`. In-flight calls reject with `is_error: "mcp server crashed"`. Auto-restart once per session with exponential backoff (1 s, 5 s, 30 s) before giving up. |
| Call timeout | Cancel request, return `is_error: "timed out after Nms"`. Server stays up. |
| Slow handshake but eventually responds | If response arrives after the window, ignore and keep `failed` — we already told the model the tools don't exist. Next session picks it up. |
| `tools/list_changed` during a turn | Apply at next turn boundary, not mid-turn, to avoid schema churn inside the model's view. |
| Malformed tool schema | Skip that tool; log once. Other tools from the server remain usable. |

All failures are non-fatal to the agent loop; the core invariant is that
an unavailable provider never takes down the built-in tools.

## 7. Beyond MCP — GitHub, Linear, etc.

Two plausible paths for the integrations users actually want (GitHub,
Linear, Slack, Gmail):

- **(A) MCP-only** — rely on upstream/community MCP servers. Zero
  bespoke code, standardized. Cost: process-per-integration, auth/refresh
  handled per server, quality varies, latency of an extra JSON-RPC hop.
- **(B) First-party providers** — implement `ToolProvider` directly in
  `packages/tools/*` using native SDKs. Better auth integration with our
  secrets dir, faster, testable, no child process.

**Recommendation: MCP-first, first-party only where it pays rent.**
Ship MCP as the primary extensibility surface so users can plug in any
server without a companion release. Additionally maintain first-party
providers for the two integrations where tight coupling matters:

1. **GitHub** — already used for core workflows (PR review, commits). A
   first-party provider can share the git credential helper and avoid
   double-auth. Keep the MCP server as a fallback/power-user option.
2. **Linear** — if/when task sync becomes a product feature (not just a
   tool call), it needs to live in the runtime anyway.

Everything else (Slack, Gmail, Calendar, Notion, Jira, Figma, …) stays
MCP-only. This keeps the companion binary small and makes the long tail
the user's problem to configure, not ours to maintain.

## 8. Migration sketch

1. Unify `ToolEntry` shapes (`execute`/`executor`) in `@agentic/tools` and
   `@agentic/runner`.
2. Introduce `ToolProvider` interface + `BuiltinProvider` wrapping
   `ALL_TOOLS`. No behavior change.
3. Add `McpProvider` + stdio transport. Land behind a config flag.
4. Add SSE transport.
5. Wire `mcp.json` loader into runtime bootstrap; providers live for the
   runtime's lifetime and are torn down on shutdown.
6. First-party GitHub provider (separate spec).

UI for enabling/disabling servers and surfacing handshake errors is a
follow-up and explicitly out of scope here.
