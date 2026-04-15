# Permissions & Approvals — Design Spec

Date: 2026-04-15
Status: Draft
Scope: Node.js runtime (`packages/app-runtime`, `packages/tools`, `packages/runner`) and the Tauri+React app that consumes bridge events. This spec extends the existing `classifyToolCall` in `bridge-protocol.ts` and the approval waiter machinery in `task-engine.ts` into a first-class, Claude-Code-style permissions system.

## 1. Threat model

Lobs Companion runs an LLM agent with filesystem and shell access against a user's workstation. Credible threats:

- **Prompt injection** from fetched web content, files, or MCP outputs coaxing the agent into destructive actions (`rm -rf`, credential exfil, `curl | sh`).
- **Overbroad writes** — edits escaping the project root (e.g. `../../etc/hosts`, `~/.ssh/authorized_keys`).
- **Accidental shell side effects** — `git push --force`, `npm publish`, `docker system prune`, migrations against prod DBs.
- **Secret disclosure** — reading `.env`, `~/.aws/credentials`, keychains; including them in tool results that feed the next LLM turn.
- **Network egress** — arbitrary `curl`/`wget` to attacker-controlled hosts.
- **Approval fatigue** — too many prompts trains the user to click through. The design must minimize prompts for safe ops.

Non-goals: sandbox escape, multi-tenant isolation, supply-chain attacks on the companion itself.

## 2. Permission modes

A single enum `PermissionMode` governs default behaviour, settable per-task (default inherited from project → global):

| Mode | Reads | Edits in project | Edits outside | Shell | Destructive |
|------|-------|------------------|---------------|-------|-------------|
| `default` | allow | ask | ask | ask | ask |
| `acceptEdits` | allow | allow | ask | ask | ask |
| `plan` | allow | **deny** | deny | deny | deny |
| `bypassPermissions` | allow | allow | allow | allow | allow (logged) |

`plan` is read-only; the engine allows `read`/`glob`/`grep`/`ls`/`find-files` but refuses any side-effecting tool. `bypassPermissions` requires explicit opt-in and is recorded as a banner in the UI plus an `audit` event on every call.

## 3. Per-tool policy

Every tool declares a static `ToolPolicy` alongside its definition in `packages/tools/src/*`:

```ts
export interface ToolPolicy {
  name: string;
  danger: "safe" | "write" | "shell" | "destructive";
  // Inspect args → decide if this specific call is more/less dangerous.
  inspect?: (input: Record<string, unknown>, cwd: string) => ArgFinding;
}
export interface ArgFinding {
  effectivePaths?: string[];   // absolute paths touched
  commandPrefix?: string;      // e.g. "git push"
  escalate?: "destructive";    // forces ask even in acceptEdits
  summary: string;             // shown in prompt
}
```

Examples:

- `read` → `safe`. No inspection.
- `write`/`edit` → `write`. `inspect` resolves `file_path` against `cwd`, reports it as `effectivePaths`, and escalates to `destructive` if the target is outside the project root or matches `**/.env*`, `**/id_*`, `**/.ssh/**`.
- `exec`/`bash` → `shell`. `inspect` parses the first token (`git`, `rm`, `npm`) plus first subcommand into `commandPrefix` (`"git push"`, `"rm -rf"`) and escalates on `rm -rf`, `git push --force`, `curl | sh`, `kubectl delete`, `dd`, `mkfs`, shutdown/reboot.
- `delete` → `destructive`. Always escalates.

This replaces the ad-hoc sets in `bridge-protocol.ts` (`WRITE_TOOLS`, `SHELL_TOOLS`, `DANGEROUS_TOOLS`).

## 4. Allow/deny lists

Users express policy as patterns. Matching is first-hit, deny beats allow at equal precedence.

```jsonc
{
  "allow": [
    "read(**)",
    "edit(src/**)",
    "write(src/**)",
    "exec(git status)",
    "exec(npm test*)",
    "exec(pnpm *)"
  ],
  "deny": [
    "edit(**/.env*)",
    "edit(../**)",
    "exec(git push*)",
    "exec(rm -rf*)",
    "exec(curl*|sh)"
  ],
  "ask": ["edit(**)", "exec(**)"]
}
```

Syntax: `<tool>(<pattern>)`. Patterns are **globs** for path-producing tools (resolved via `ToolPolicy.inspect.effectivePaths`) and **command-prefix globs** for shell tools (matched against `commandPrefix`; `*` matches within a segment, `**` across). Tool name `*` matches any tool.

## 5. Config files & precedence

Two layers, merged at session start:

- Global: `~/.lobs-companion/permissions.json`
- Project: `<project.rootPath>/.lobs-companion/permissions.json`

Schema:

```jsonc
{
  "mode": "default",
  "allow": [...], "deny": [...], "ask": [...],
  "sessionTTLMinutes": 120
}
```

Precedence for a decision on a single call:

1. Session grants (in-memory, this task).
2. Project `deny` → hard deny.
3. Global `deny` → hard deny.
4. Project `allow` → allow.
5. Global `allow` → allow.
6. Project `ask` / Global `ask` / policy default → ask.
7. Mode override (`plan` forces deny on non-safe; `bypassPermissions` forces allow).

Rationale: project denies trump global allows, so a repo can tighten but not loosen the user's floor (except by explicit project allow of a tool the global didn't mention).

## 6. Runtime flow

Integrated into `TaskEngine.runMicroTurn` where `classifyToolCall` is called today:

1. Tool call extracted from LLM response.
2. `PolicyEngine.decide({ tool, input, cwd, mode, config, session })` returns `{ decision: "allow"|"deny"|"ask", reason, finding }`.
3. `allow` → execute; emit `task_tool_call { status: "running" }`.
4. `deny` → skip execution, push a synthetic `tool_result { is_error: true, content: "Denied by policy: <reason>" }`, emit `permission_denied` audit.
5. `ask` → create an `Approval` (as today) **plus** emit `permission_request` with the finding, options, and suggested scopes. Engine awaits a `permission_response`.
   - Response choices: `once`, `session` (grant this pattern for session TTL), `always` (persist to project config), `reject`, `reject_and_steer { message }`.
   - On `reject_and_steer`, rejection text is injected into `state.steerQueue` so the model can try another approach.
6. `bypassPermissions` short-circuits step 2 to allow but still emits audit + `permission_bypass` event.

The existing `resolveApproval` path is preserved for backwards compatibility; the new bridge handler `resolvePermission(requestId, response)` is a superset.

## 7. Audit log

Append-only JSONL at `~/.lobs-companion/audit.log`, rotated at 50 MB (`.1`, `.2`). One line per decision:

```json
{"ts":"2026-04-15T12:00:00Z","taskId":"t-1","projectId":"p-1","tool":"exec","input":{"command":"git push"},"commandPrefix":"git push","paths":[],"decision":"ask","resolution":"reject","mode":"default","user":"rsymonds@umich.edu","reason":"matched project deny: exec(git push*)"}
```

Written synchronously before the tool executes (decision) and after resolution (resolution update via a second line with same `auditId`). Never logs file contents; logs paths and command prefixes only.

## 8. Session permissions

`Session` holds an in-memory `Map<patternKey, expiresAt>`. "Approve for session" adds the exact `{tool, pattern}` pair (e.g. `exec(npm test*)`) with TTL from config (default 120 min). Cleared on task end unless promoted to `always`. The UI surfaces active session grants so the user can revoke them.

## 9. Bridge event schema

Added to `NodeToSwiftMessage` / Swift→Node in `bridge-protocol.ts`:

```ts
// Node → UI
| { type: "permission_request"; params: {
    taskId: string; requestId: string; toolCallId: string;
    tool: string; input: Record<string, unknown>;
    finding: ArgFinding; danger: ToolPolicy["danger"];
    mode: PermissionMode; matched?: { rule: string; source: "session"|"project"|"global"|"default" };
    options: Array<"once"|"session"|"always"|"reject"|"reject_and_steer">;
  } }
| { type: "permission_decision"; params: {
    taskId: string; requestId: string; decision: "allow"|"deny"; reason: string; auditId: string;
  } }
| { type: "audit"; params: { auditId: string; entry: Record<string, unknown> } }

// UI → Node
| { type: "permission_response"; params: {
    requestId: string; choice: "once"|"session"|"always"|"reject"|"reject_and_steer";
    steerMessage?: string; persistPattern?: string;
  } }
```

`permission_request` replaces the engine's current `task_approval` for tool-gated calls. `task_approval` remains for plan-level approvals.

## 10. Out of scope

- Prompt UI (modal design, keyboard affordances, diff preview rendering). Consumed by `app/src/` but not specified here.
- Sandboxing (seatbelt/landlock) — future work; this spec gates at the tool dispatch layer only.
- MCP tool policy specifics (handled generically via `ToolPolicy` registration by the MCP adapter).
- Encryption of the audit log.
