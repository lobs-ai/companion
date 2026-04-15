# Implementation Plan — Lobs Companion

Companion to `SPEC.md`. Defines milestones, exit criteria, and sequencing.

## Bridge revision: Unix domain socket, not stdin/stdout

`SPEC.md` §6.2 originally specified JSON-RPC over stdin/stdout. Switching to a **Unix domain socket** at `~/.lobs-companion/run/agent.sock`.

Why:
- stdout stays free for logs and crash traces. Mixing protocol and logs on one stream is a debugging tax you pay forever.
- Bidirectional framed messaging is native; no hand-rolled length-prefix or line-buffering bugs.
- Filesystem permissions (user-only `0700` on the `run/` dir) give us access control without a port or token.
- Node can be restarted without Swift respawning it. A debug UI or test harness can connect to the same socket.
- Swift has first-class support via `Network.framework` (`NWConnection` with `NWEndpoint.unix`). Node has `net.createServer({ path })`.

Wire format: newline-delimited JSON-RPC 2.0 (one message per line, UTF-8). Same schema as before — only the transport changes.

Lifecycle:
1. Swift launches the Node process with the socket path as an env var.
2. Node binds the socket, writes its PID to `run/agent.pid`, and prints `ready` on stdout.
3. Swift sees `ready`, connects to the socket, and starts exchanging JSON-RPC.
4. On shutdown, Swift sends `shutdown`; Node unlinks the socket and exits. Crash path: Swift sees EOF on the socket and can respawn.

---

## Milestones

Each milestone has a **scope**, a **deliverable**, and **exit criteria**. Exit criteria are binary: met or not met. No milestone is "done" without them.

### M0 — Repo hygiene (0.5 day)

**Scope.** Prep the monorepo for app work.

- Add `app/` directory placeholder with a README noting it's reserved for the Swift app.
- Add a root `package.json` workspace entry if missing; confirm `npm run build` and `npm run typecheck` pass clean.
- Create `~/.lobs-companion/` layout script: `scripts/bootstrap-home.sh` creates `keys.json` (chmod 600), `sessions/`, `memory/`, `projects/`, `run/` (chmod 700).

**Exit.** `npm run build` green. Bootstrap script idempotent.

### M1 — Runtime CLI (1 week)

**Scope.** Wire the existing `@companion/*` packages into a single Node entry point that runs one agent turn end-to-end. No bridge, no socket — just a terminal loop.

- `packages/app-runtime/` new package.
- Entry: `companion-runtime --project <path>`.
- Reads `~/.lobs-companion/keys.json` → passes to `@companion/config`.
- Reads project context (AGENTS.md, README.md, git state) on startup.
- Reads user input from stdin, runs the agent loop via `@companion/runner`, streams tokens to stdout.
- Tool calls execute inline and print output.

**Exit.**
- `companion-runtime --project ~/some/repo` runs a multi-turn conversation in the terminal.
- `exec`, `read`, `write`, `edit`, `grep`, `glob` tools all work.
- Keys loaded from file, not env vars.

### M2 — Session persistence (3 days)

**Scope.** Durable transcripts and resumption.

- Append each turn to `~/.lobs-companion/sessions/{id}/transcript.jsonl` before the response returns.
- `companion-runtime --resume <session-id>` replays the transcript and continues.
- Auto-name sessions: `{project-slug}-{YYYYMMDD}-{shortHash}`.
- Write `context.json` on session start, `state.json` on each turn.

**Exit.**
- Force-kill the runtime mid-turn. Restart with `--resume`. Transcript is intact up through the last committed turn.
- Sessions directory survives multiple sessions without collision.

### M3 — Memory extraction (4 days)

**Scope.** Post-session learning.

- On clean shutdown, runtime spawns a final extraction prompt over the transcript → writes to `memory/permanent.db` (semantic) and `projects/{id}/facts.json` (structured) via `@companion/memory`.
- Add an incremental extraction path: if the session crashes, next launch detects the orphaned session and runs extraction on the partial transcript before starting new work.
- Memory search exposed as a tool (`memory_search`) so the agent can pull its own prior context.

**Exit.**
- Run a session that teaches the agent a fact. Close. Start a new session in the same project. Ask about the fact — agent retrieves it via `memory_search`.

### M4 — Bridge daemon mode (1 week)

**Scope.** Same runtime, now speaks JSON-RPC over a Unix socket.

- Add `companion-runtime --daemon --socket <path>` mode.
- Implement the bridge protocol from `AGENTS.md`: `user_message`, `token`, `tool_call` (with `requires_confirmation`), `tool_result`, `cancel`, `shutdown`, `status`, `error`, `session_state`.
- Classify each tool call for confirmation: writes, deletes, shell `exec`, network beyond allowlist → `requires_confirmation: true`. Reads, searches, globs → false.
- Cancellation: on `cancel`, abort the in-flight LLM stream and any pending tool; emit `status: cancelled`.
- A throwaway Node CLI client (`scripts/bridge-repl.ts`) connects to the socket and mimics Swift's side — proves the protocol without Swift.

**Exit.**
- `bridge-repl.ts` holds a multi-turn conversation via the socket.
- Cancel mid-stream works: tokens stop, status arrives, next `user_message` is accepted cleanly.
- Tool confirmation round-trip works: bridge client receives `tool_call` with the flag, replies with approve/reject, agent proceeds or skips.

### M5 — Tauri + React shell (2 weeks)

**Scope.** Beautiful UI, no agent wired in yet.

- Set up Tauri project with React + TypeScript frontend under `app/`
- Main window with three-panel layout (Context | Conversation | Tool Output) and always-visible Input Bar
- Panel show/hide/resize with spring animation
- Command palette (⌘K) skeleton
- Keyboard shortcuts registered (⌘K, ⌘Enter, ⌘B, ⌘J, Esc)
- Design tokens in a single CSS file (colors, spacing, typography) matching SPEC §3
- Mock conversation data so the panels look alive

**Exit.**
- `npm run tauri build` produces a runnable `.app`.
- All panels animate smoothly. Keyboard shortcuts fire the right actions (even if those actions are stubs).
- Window chrome, glass morphism, and typography match the spec pixel-for-pixel on a Retina display.

### M6 — Bridge integration (1 week)

**Scope.** Tauri + React talks to the Node runtime.

- Tauri spawns `companion-runtime --daemon` as a child process
- Unix socket connection via Rust `tokio` + `tokio-net` for JSON-RPC
- Conversation panel wired to `token` and `tool_call` streams
- Tool Output panel renders `tool_output` events (terminal output, diffs)
- Confirm/reject UI for `requires_confirmation: true` tool calls
- Crash handling: if the Node process dies, show an inline error and offer to restart

**Exit.**
- Type a message in the UI. Get a streamed response. See tool calls render. Confirm a destructive op. See the diff.
- Kill the Node process externally. UI shows disconnect banner, offers restart, resumes the session on reconnect.

### M7 — Project and memory UI (1 week)

**Scope.** Make memory and project context usable from the UI.

- Context panel: current project header, auto-detected context files list, memory search box, session list (recent / by-project / all).
- Project switcher in the title bar.
- Session resume from the context panel.
- Memory browser: search, view, pin, delete entries.

**Exit.**
- Switch projects from the UI. Context reloads. Sessions filter to the selected project.
- Search permanent memory from the UI and see results.

### M8 — Polish (1 week)

**Scope.** Premium-feel details.

- File edit preview with inline diff + accept/reject keys (⌘Y / Esc).
- Thinking indicator (soft pulsing glow, not a spinner).
- Panel sizes persisted across launches.
- Settings panel (provider, model, temperature, keybinds).
- App icon, Dock menu, About window.
- First-run experience: detects missing `keys.json`, walks through setup.

**Exit.**
- Cold-launch the app on a clean machine. Onboarding completes in under 2 minutes. First message streams a response.

---

## Phase ordering rationale

M1 → M2 → M3 → M4 is the critical path: each one is independently valuable and de-risks the agent runtime before any Swift work begins. M4's `bridge-repl.ts` is what lets us build M5 (Swift UI) against mock data and wire M6 cleanly — the protocol is already proven by the time Swift starts talking to it.

M5 can run in parallel with M2/M3 if there's a designer's itch, but only after M1 is shipped — you don't want to design UI for an agent that doesn't work yet.

## Known risks

- **Streaming cancellation.** Anthropic's streaming API needs careful abort handling to avoid leaking requests. Test this hard in M4.
- **Tool confirmation UX latency.** Round-tripping through Swift for every confirmation adds UI-thread dependency. If it feels slow, batch consecutive safe calls or add a "trust this session" escape hatch.
- **Socket lifecycle on crash.** Stale `.sock` files need to be unlinked on startup. Stale `.pid` files need liveness check (kill -0).
- **Context window blowup.** The 20-turn + rolling summary policy is a guess. M3 and M6 together will surface whether it holds.
- **Swift/Node version drift.** Pin the Node version (`.nvmrc`) and ship it bundled with the app in M8. Don't rely on the user's system Node.

## Scope discipline

Non-goals reiterated from SPEC §2: no Windows, no Linux, no mobile, no daemon, no cloud sync, no plugin system. If a milestone grows to include any of these, split it out and defer.
