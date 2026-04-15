# AGENTS.md — Lobs Companion

Instructions for AI agents working on this repository.

## What this repo is

Lobs Companion — a macOS-native AI collaborator. React (TypeScript) owns the UI; a Node.js/TypeScript agent runtime owns the brain. The two halves are bridged via JSON-RPC over a Unix domain socket, with Tauri (Rust) as the native macOS shell.

The `@companion/*` packages in `packages/` form the agent runtime. The `app/` directory contains the Tauri + React shell.

Read `SPEC.md` for the design and `IMPLEMENTATION.md` for milestones and exit criteria. Read both before making architectural choices.

## User

Built for Rafe specifically. Single-user, local-only, macOS-only. No multi-tenant concerns, no cloud, no daemon. Launch-only — the app runs only when invoked.

## Repo layout

```
packages/           Node.js agent runtime (seeded from lobs-ai/agentic)
  config/           Config loading, model tiers, key resolution
  llm/              Provider abstraction (Anthropic, OpenAI, LM Studio)
  memory/           SQLite + file-backed memory
  runner/           Agent loop, hooks, subagents
  tools/            File ops, shell, search
app/                Tauri + React app (native macOS shell)
  src/              React TypeScript UI components
  src-tauri/        Rust Tauri backend (socket bridge, menu, shortcuts)
  package.json      React dependencies
SPEC.md             Design spec
AGENTS.md           This file
```

## Conventions

- **TypeScript strict, ESM only.** Match the existing package style.
- **No new top-level packages without a reason.** Extend existing ones first.
- **No comments unless the why is non-obvious.** Self-documenting code preferred.
- **No markdown docs unless asked.** Work from SPEC.md; don't spawn parallel design files.
- **Don't commit unless asked.** Ever.

## Key decisions already made (don't re-litigate)

- Tauri + React + Node split. Tauri spawns Node as a child process; they communicate via JSON-RPC over a Unix domain socket at `~/.lobs-companion/run/agent.sock`. Not stdin/stdout (mixes logs with protocol), not Electron, not pure Swift, not XPC.
- Sessions end when the window closes. Memory extraction runs on close.
- Three memory layers: session / project / permanent.
- API keys live in `~/.lobs-companion/keys.json` (plain JSON, chmod 600). Not Keychain. Simpler for Phase 1; revisit if threat model changes.
- Tool confirmation: the Node runtime tags each tool call with `requires_confirmation: bool`. React renders the prompt. React does not classify.

## Storage layout

```
~/.lobs-companion/
├── keys.json          # { anthropic: "sk-...", openai: "...", ... }  chmod 600
├── config.json        # user prefs
├── run/               # chmod 700 — agent.sock, agent.pid
├── sessions/{id}/
├── memory/
└── projects/{id}/
```

## Bridge protocol (Node ↔ Tauri)

JSON-RPC 2.0 over a Unix domain socket at `~/.lobs-companion/run/agent.sock`, newline-delimited. Every message is one line of UTF-8 JSON. Tauri spawns Node with the socket path as an env var; Node binds the socket and prints `ready` on stdout; Tauri connects. stdout stays reserved for logs and crash traces — no protocol traffic there.

**Tauri → Node:** `user_message`, `tool_result`, `confirm_tool`, `cancel`, `set_project`, `shutdown`.
**Node → Tauri:** `token`, `tool_call` (with `requires_confirmation`), `tool_output`, `status`, `error`, `session_state`.

Cancellation: Tauri sends `cancel` with a request ID; Node aborts the in-flight turn and emits `status: cancelled`. In-flight tool calls are abandoned, not awaited.

Crash recovery: Node appends each turn to `sessions/{id}/transcript.jsonl` before responding. On relaunch, Tauri can resume by replaying the last session's transcript.

## Context window policy (v1)

- Keep the last N turns verbatim (default N=20).
- Older turns are replaced by a rolling summary, regenerated every 10 turns.
- Pinned context (AGENTS.md, project metadata, recent git state) is always in the system prompt, never summarized.
- Permanent memory is injected on demand via memory search, not prepended wholesale.

Revisit after Phase 4 once we have real session data.

## Session organization (v1)

Flat list, sorted by last-active. Each session has:
- Auto-generated name: `{project-slug}-{YYYYMMDD}-{shortHash}`
- User-editable title (defaults to the first user message, truncated)
- Project binding (git root)
- Tags (free-form, optional)

Context panel shows: recent (last 7 days), by project (grouped), all (searchable). No hierarchy. No folders.

## Milestone gates

See `IMPLEMENTATION.md` for full milestone definitions. We are in **M4 complete, M5 in progress**. Near-term order:

- **M1** — terminal CLI runtime wiring `@companion/*` packages end-to-end. ✅
- **M2** — session persistence (`transcript.jsonl` append-on-turn, `--resume`). ✅
- **M3** — post-session memory extraction + `memory_search` tool. ✅
- **M4** — daemon mode speaking JSON-RPC over the Unix socket, proven with a throwaway Node repl client. ✅
- **M5** — Tauri + React shell. UI without agent wiring.
- **M6** — Bridge integration. React talks to Node runtime.
- **M7** — Project and memory UI.
- **M8** — Polish.

Each milestone has binary exit criteria in `IMPLEMENTATION.md`. Don't mark one done without meeting them.

## Things that are NOT in scope

- Windows/Linux support
- Mobile apps
- Multi-user / team features
- Background daemon or menu bar agent
- Cloud sync
- Plugin system for third-party tools

These are listed in SPEC.md §2 and §7 as explicit non-goals. If a change pulls toward any of these, stop and ask.
