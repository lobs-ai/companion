# Tool Wiring Into Agent Task Loop — Design Spec

Date: 2026-04-15
Status: Draft (design only, no implementation)
Scope: How `@agentic/tools` are invoked inside `TaskEngine`, how results stream over the bridge protocol, and how the UI observes tool activity.

Out of scope (referenced as hooks):
- Approvals UX beyond current pass-through → spec #4
- Diff rendering / artifact UI → spec #2
- MCP tool sourcing → spec #3

## 1. Current State

Verified by reading `packages/app-runtime/src/task-engine.ts`, `task-daemon.ts`, `bridge-protocol.ts`, `task-protocol.ts`, `packages/runner/src/tool-registry.ts`, `agent-loop.ts`, and `packages/tools/src/index.ts`.

Wired today:
- `task-daemon.init()` registers every entry from `@agentic/tools#ALL_TOOLS` into the runner's `tool-registry`, then derives `toolDefs` via `getToolDefinitions([...])` and hands them to `TaskEngine`.
- `TaskEngine.runMicroTurn` calls the LLM with `this.deps.toolDefs`, parses `tool_use` blocks, and executes each via `executeToolByName(name, input, cwd)` imported directly from `@agentic/tools` — NOT via the runner registry.
- Per tool call the engine emits `task_tool_call`, `task_activity` (kind `tool_call`), and for `write`/`edit` a `task_artifact` + `file_edit` activity.
- `classifyToolCall` gates consequential tools behind `task_approval` + `approvalWaiters`.
- Results are fed back into `state.messages` as `tool_result` blocks; the conversation persists in-memory only (not in `TaskRecord`).

Not wired / inconsistent:
- Runner `tool-registry.executeTool` is registered but unused by `TaskEngine` (dual execution path — registry registration is dead weight in the task loop).
- Tool definitions filter-list in `task-daemon` omits `code_search` even though it is in `ALL_TOOLS`.
- No streaming progress: long-running `exec`/`grep` are opaque until completion. `tool_output` in `bridge-protocol.ts` exists but is unused by the engine.
- Results are truncated to 400 chars for activity but the full output only lives in transient `messages`; transcripts/`TaskRecord` have no durable tool-call log.
- Hook registry (`resetHookRegistry`) is reset but no pre/post tool hooks are subscribed.
- No cancellation is propagated into a running tool executor (the engine only checks `cancelled` between iterations).

## 2. Gap Analysis

| Layer | Gap |
|---|---|
| Engine → Registry | Engine bypasses runner registry; duplicate source of truth for execution. |
| Tool definitions | Hardcoded allow-list in daemon; no project-level policy; `code_search` missing. |
| Streaming | No `tool_progress` events; `exec` stdout buffered to completion. |
| Transcript | `TaskRecord` has activities + artifacts but no `toolCalls` collection with full input/output. |
| Cancellation | No `AbortSignal` plumbed to tool executors. |
| Errors | Thrown errors become `is_error: true` tool results but never surface structured codes. |
| UI | `app/src/` renders activities but has no tool-call detail pane (input JSON, full output). |

## 3. Design

### 3.1 Unify Execution Through Runner Registry

`TaskEngine` should call `runner.executeTool(name, input, toolUseId, cwd, { signal })` instead of `executeToolByName`. Registry entries wrap `@agentic/tools` executors and additionally:
- Accept an optional `AbortSignal`.
- Accept an optional `onProgress(chunk: string)` callback (used by `exec` for streamed stdout; no-op for others).
- Return `{ output, isError, sideEffects? }` — matches existing registry shape.

`task-daemon` continues to be the single registration site. The hardcoded allow-list becomes `ALL_TOOLS.map(t => t.definition.name)` (fixes `code_search`) with a future `ProjectRecord.toolPolicy` override (hook for spec #4).

### 3.2 Invocation Flow

```
LLM response
  └─ tool_use block
       └─ engine emits task_tool_call {status: "running" | "awaiting_approval"}
            └─ (optional) approval gate → task_approval / resolveApproval
                 └─ registry.executeTool(name, input, id, cwd, {signal, onProgress})
                      ├─ onProgress → emit task_tool_progress (new)
                      └─ resolves → emit task_tool_result (new) + task_activity(tool_call)
                           └─ append tool_result block to messages
                                └─ loop
```

### 3.3 Transcript Serialization

Add `TaskRecord.toolCalls: TaskToolCall[]`:

```ts
interface TaskToolCall {
  id: string;              // tool_use_id
  stepId: string;
  name: string;
  input: Record<string, unknown>;
  status: "running" | "awaiting_approval" | "succeeded" | "failed" | "rejected" | "cancelled";
  output?: string;         // full, capped at e.g. 64 KiB
  outputTruncated?: boolean;
  isError?: boolean;
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
}
```

The engine appends/updates entries through `saveTask`. The existing `task_activity` + `task_tool_call` events remain; UI pulls richer detail from `TaskRecord.toolCalls` via hydrate.

### 3.4 UI

`HomeView` / activity stream gains a clickable tool-call row that opens a side panel showing pretty-printed input JSON and raw output (with virtualized scrolling for long `exec`/`grep` output). Progress events update a spinner + partial output buffer. Diff rendering for `edit`/`write` is a placeholder slot delegated to spec #2.

## 4. Bridge Event Schema

Extend `RuntimeToFrontendMessage` (`task-protocol.ts`) and align with `NodeToSwiftMessage`:

```ts
// existing, clarified
{ type: "task_tool_call", params: {
    taskId, toolCallId, stepId, name, input,
    status: "running" | "awaiting_approval"
}}

// NEW — streaming progress
{ type: "task_tool_progress", params: {
    taskId, toolCallId, chunk: string, stream: "stdout" | "stderr" | "info",
    seq: number
}}

// NEW — terminal result (replaces implicit activity-only signal)
{ type: "task_tool_result", params: {
    taskId, toolCallId,
    status: "succeeded" | "failed" | "rejected" | "cancelled",
    output: string, outputTruncated: boolean, isError: boolean,
    durationMs: number
}}

// NEW — structured error surface
{ type: "task_tool_error", params: {
    taskId, toolCallId, code: string, message: string, retryable: boolean
}}
```

Frontend→runtime gains `task_tool_cancel { taskId, toolCallId }` which flips the `AbortController` for the running executor.

## 5. Testing Strategy

- Unit: extend `task-daemon.test.ts` and `task-store.test.ts`; add `tool-wiring.test.ts` covering registry delegation, `task_tool_progress` sequencing, abort propagation, and serialization into `TaskRecord.toolCalls`.
- Contract: expand `bridge-protocol.test.ts` to round-trip every new message through `parseIncoming` / `buildNotification` and to assert JSON-RPC line framing.
- Integration: fake `LLMClient` that scripts `tool_use` blocks for each of `read`, `grep`, `exec` (streaming), `write` (approval + artifact), and `code_search`; assert the full event sequence and final transcript.
- UI: React Testing Library smoke on the tool-call panel with fixtures from the integration fake.

## 6. Hooks to Future Specs

- Approvals (#4): `classifyToolCall` becomes a pluggable policy; `task_tool_call.status = "awaiting_approval"` already exists.
- Diff UI (#2): `task_artifact` events for `write`/`edit` provide the attachment point.
- MCP (#3): registry is the single registration seam — MCP client adapters register entries with the same `ToolEntry` shape.
