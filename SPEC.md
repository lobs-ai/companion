# Lobs Companion — Design Specification

> **Status:** Planning. Not building yet.
> **Date:** 2026-04-14
> **Seed:** Built on `lobs-ai/agentic` packages (config, llm, memory, runner, tools)

---

## 1. Vision

A personal AI companion that lives on Rafe's Mac, always ready, deeply contextual. Unlike cloud-hosted agents, it runs locally — fast, private, and fully yours. It knows your projects, your preferences, your voice. It's the difference between an AI that answers questions and an AI that actually works alongside you.

**Core metaphor:** Not a chatbot. A **collaborator**. Someone sitting next to you who already knows your codebase, your writing style, your deadlines, your taste.

**Primary inspiration:** Claude Code's CLI product quality + Claude Cowork's persistent session model + the permanence and depth of Lobs's memory system. Built as a native macOS app using **Tauri + React**, not a terminal tool.

---

## 2. What We're Building

**Lobs Companion** — a macOS Swift app with a persistent AI session that:

- Runs only when launched (not a background daemon, not always-on monitoring)
- Has permanent memory of Rafe's projects, preferences, and working patterns
- Reads AGENTS.md, README.md, and other project context files automatically
- Supports bidirectional editing — Rafe can edit files, the AI can edit files
- Works as a coding assistant, paper writer, research tool, and general-purpose collaborator
- Integrates deeply with macOS (keyboard shortcuts, clipboard, notifications, file system)
- Has a beautiful, fast UI that feels like a premium product

**Not building:**
- A general-purpose product for other users (this is built for Rafe specifically)
- A cloud service or multi-tenant system
- A mobile app (macOS only at first)
- A background daemon or system tray agent

---

## 3. Design Language

### Aesthetic

**Dark glass morphism** — frosted glass panels, subtle blur layers, depth through translucency. Think visionOS meets Linear meets a terminal that grew up.

Primary background: `#0A0A0F` (near-black with a blue undertone)
Glass surfaces: `rgba(255, 255, 255, 0.05)` with `backdrop-filter: blur(20px)`
Primary accent: `#6366F1` (indigo — distinctive but not loud)
Success/signal: `#10B981` (emerald)
Warning: `#F59E0B` (amber)
Text primary: `#F1F5F9`
Text secondary: `#64748B`
Text muted: `#334155`

### Typography

- **Display / headings:** SF Pro Display (system font, weight 600-700)
- **Body / UI:** SF Pro Text (system font, weight 400-500)
- **Code / terminal:** SF Mono (system monospace, weight 400)
- **Sizes:** 11px (muted labels), 13px (body), 15px (emphasis), 20px (section heads), 32px (display)

### Spatial System

- Base unit: 4px
- Component padding: 12px / 16px / 24px
- Section spacing: 32px / 48px
- Border radius: 8px (cards), 12px (panels), 20px (modals)
- Subtle borders: `rgba(255, 255, 255, 0.08)`

### Motion Philosophy

Animations should feel **physical and responsive** — never decorative, always communicative. Three tiers:

1. **Micro-interactions** (50-150ms): Button press scaling (0.97x), hover glows, focus rings. Communicate that the UI is alive.
2. **Panel transitions** (200-300ms): Slide-in/slide-out for sidebars and panels using spring physics (damping 0.8, response 0.3).
3. **Content transitions** (300-500ms): Message bubbles fade + slide in. File diffs animate. Status changes pulse gently.

**Never** use linear easing. Default to `ease-out` for entrances, `ease-in-out` for state changes.

### Visual Assets

- **Icons:** SF Symbols exclusively — consistent stroke weight, system-native feel
- **No external icon libraries** — keep it tight and native
- **Decorative:** Subtle grid dot patterns on empty states. Gradient orbs in the background for depth. Nothing that competes with content.
- **Status indicators:** Colored dots (8px) for session state — green (active), amber (thinking), gray (idle)

---

## 4. UI Architecture

### Window Model

**Single main window** with a flexible panel layout. Not a tabbed interface — everything lives in one space, organized by panels that slide and resize.

```
┌─────────────────────────────────────────────────────────────┐
│  [Title Bar — drag to move, traffic lights top left]        │
├──────────┬──────────────────────────────┬───────────────────┤
│          │                              │                   │
│  Context │       Conversation             │   Tool Output     │
│  Panel   │       (messages, edits,       │   Panel           │
│  (files, │       thinking, results)       │   (terminal,      │
│  memory, │                              │   diffs, search)  │
│  context)│                              │                   │
│          │                              │                   │
├──────────┴──────────────────────────────┴───────────────────┤
│  [Input Bar — always visible at bottom]                    │
└────────────────────────────────────────────────────────────┘
```

### Panels

**1. Context Panel (left, 280px, collapsible)**
- Current project selector (dropdown with recent projects)
- Active context files (AGENTS.md, README.md, .env, etc. — auto-detected)
- Memory browser — search and browse permanent memories
- Session history — past sessions with summaries
- Project knowledge — extracted facts about this project

**2. Conversation Panel (center, flex)**
- Message thread: user messages (right-aligned, indigo bubble), assistant messages (left-aligned, glass bubble)
- Inline code blocks with syntax highlighting
- File edit previews with diff highlighting
- Tool use indicators (small tags showing which tools ran)
- Thinking indicator (when the model is reasoning)

**3. Tool Output Panel (right, 400px, collapsible, resizable)**
- Terminal output (when running shell commands)
- File diffs (before/after edits)
- Search results (grep, find, glob results)
- Web search results
- Any structured output from tools

**4. Input Bar (bottom, always visible)**
- Multi-line text input with auto-growing height
- Attach files via drag-and-drop or button
- Command palette trigger (⌘K)
- Send button + keyboard shortcut (⌘+Enter)

### Input Modes

The input bar supports three modes, toggled via tabs or keyboard:

1. **Chat mode** — natural language conversation. Default.
2. **Edit mode** — starts with a file path, the AI edits that file. Activated by typing a filename or `@filename`.
3. **Command mode** — direct command entry (`/grep`, `/bash`, `/search`). Activated by `/`.

### Keyboard Shortcuts (global, macOS-native)

| Shortcut | Action |
|---|---|
| ⌘K | Open command palette |
| ⌘Enter | Send message |
| ⌘B | Toggle context panel |
| ⌘J | Toggle tool output panel |
| ⌘/ | Toggle command mode |
| ⌘[ | Previous message |
| ⌘] | Next message |
| Esc | Cancel current request / close modal |
| ⌘S | Save session / force memory write |
| ⌘1-5 | Switch project context (configurable) |

### Special UI Elements

**Command Palette (⌘K)**
Full-screen overlay with fuzzy search. Actions, recent commands, context switches, settings — everything accessible from here. No mouse required.

**File Edit Preview**
When the AI proposes an edit, show a diff view inline in the conversation. Rafe can accept (⌘+Y), reject (Esc), or modify before accepting. The edit only applies when accepted.

**Thinking Indicator**
A subtle pulsing animation in the conversation panel when the model is mid-reasoning. Not a spinner — a soft glow that suggests activity without being distracting.

---

## 5. Core Systems

### 5.1 Memory System

**Three-layer memory architecture:**

**Layer 1 — Session Memory**
- Full transcript of the current session
- Accumulated context for this session only
- Lost when the app closes

**Layer 2 — Project Memory**
- Stored per-project (identified by git repo root)
- AGENTS.md, README.md, project config files
- Extracted facts: tech stack, architecture, key patterns, TODOs
- Persisted in SQLite under `~/.lobs-companion/projects/{project-id}/`

**Layer 3 — Permanent Memory**
- Global across all sessions
- Preferences, working style, non-project context
- Stored in `~/.lobs-companion/memory/`
- Indexed for semantic search
- Updated proactively by the AI after significant interactions

**Memory extraction trigger:**
After each session ends (app closes), the AI reviews the transcript and extracts:
- New facts learned
- Changes to project state
- Preferences expressed
- Tasks completed or deferred

### 5.2 Context System

**Auto-detected context files** (read automatically when a project is opened):
- `AGENTS.md` — agent instructions and project conventions
- `README.md` — project overview
- `CONTEXT.md` / `CTX.md` — custom context files
- `.github/CODEOWNERS` — ownership context
- `*.config.*` / `*.config.*` — config file patterns
- `.env.example` — environment variable names (not values)

**Context is fed to the model as:**
1. A system prompt section with project metadata
2. Injected file contents for key context files (AGENTS.md always, others on demand)
3. Recent git commits and branch state

**Context window management:**
- The model sees the full transcript + project memory
- If context exceeds the limit, older messages are compressed or summarized
- Key decisions and facts are periodically extracted to permanent memory to preserve them

### 5.3 Tool System

Tools are the agent's hands. The tool system is built on the `agentic/packages/tools` foundation.

**File system tools:**
- `read` — read file contents (with line ranges, syntax highlighting hints)
- `write` — create or overwrite files
- `edit` — patch a file with a unified diff
- `glob` — find files by pattern
- `find` — find files by content
- `ls` — list directory contents

**Shell tools:**
- `exec` — run a shell command with timeout, capture output
- `bash` — alias for exec

**Search tools:**
- `grep` — search file contents with regex
- `code_search` — semantic code search across the codebase

**Web tools:**
- `web_search` — search the web
- `web_fetch` — fetch a URL

**Agent tools:**
- `spawn_agent` — launch a sub-agent for focused work
- `delegate_task` — hand off a task to a sub-agent and collect results

**Project tools:**
- `git_log` — recent commits
- `git_diff` — uncommitted changes
- `git_status` — current branch state

**All tools:**
- Have clear, minimal schemas (inputs/outputs are simple types)
- Output is captured and displayed in the Tool Output panel
- Any tool can be used by Rafe directly via command mode (`/exec`, `/grep`)
- Dangerous operations (delete, network calls beyond web search) always require confirmation

### 5.4 Model / LLM Integration

Built on `agentic/packages/llm` with provider abstraction.

**Default provider:** Anthropic (Claude Sonnet 4)
**Fallback:** OpenAI (GPT-4o) if Anthropic is unavailable
**Local option:** Local models via LM Studio (Qwen, Llama) for offline use

**Configuration:**
- Provider and model selected in Settings
- Temperature and other params configurable per-session or globally
- API keys stored in macOS Keychain (never written to disk in plain text)

**Streaming:**
- Responses stream token-by-token into the conversation
- The model can stream tool outputs as well (for long-running commands)

### 5.5 Session Management

**Session = one window open session.**
- When the app closes, the session ends and the AI performs memory extraction
- Sessions are named by project + date + a short hash
- Past sessions are listed in the Context Panel
- Resuming a session: re-opens the conversation thread, re-establishes context

**Session files:**
- `~/.lobs-companion/sessions/{session-id}/transcript.json`
- `~/.lobs-companion/sessions/{session-id}/context.json`
- `~/.lobs-companion/sessions/{session-id}/memory-extract.json` (post-session)

---

## 6. Architecture

### High-Level

```
┌─────────────────────────────────────────────────────────┐
│                    Tauri + React App                     │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐ │
│  │ Context     │  │ Conversation│  │ Tool Output      │ │
│  │ Panel       │  │ Panel       │  │ Panel            │ │
│  └─────────────┘  └─────────────┘  └─────────────────┘ │
│  ┌─────────────────────────────────────────────────────┐│
│  │ Input Bar                                            ││
│  └─────────────────────────────────────────────────────┘│
├─────────────────────────────────────────────────────────┤
│                    Tauri (Rust)                         │
│  Window management, keyboard shortcuts, menu bar        │
│  Native file dialogs, Unix socket bridge                │
├─────────────────────────────────────────────────────────┤
│                 Tauri ↔ Node.js Bridge                  │
│  (Unix domain socket at ~/.lobs-companion/run/agent.sock)│
│  React owns the UI. Node.js owns the agent runtime.     │
├─────────────────────────────────────────────────────────┤
│              Node.js Agent Runtime (TypeScript)          │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────────┐  │
│  │ Runner   │ │ Memory   │ │ Tools    │ │ LLM        │  │
│  │ Package  │ │ Package  │ │ Package  │ │ Package    │  │
│  └──────────┘ └──────────┘ └──────────┘ └────────────┘  │
│  ┌──────────────────────────────────────────────────┐   │
│  │ Config Package                                    │   │
│  └──────────────────────────────────────────────────┘   │
├─────────────────────────────────────────────────────────┤
│              React State (Zustand)                      │
│  Conversation state, panel visibility, current project  │
│  Memory search results, session list                     │
├─────────────────────────────────────────────────────────┤
│              Local File System                          │
│  ~/.lobs-companion/                                     │
│  ├── config.json                                        │
│  ├── sessions/                                          │
│  ├── memory/                                            │
│  └── projects/                                         │
└─────────────────────────────────────────────────────────┘
```
┌─────────────────────────────────────────────────────────┐
│                    SwiftUI App                          │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐ │
│  │ Context     │  │ Conversation│  │ Tool Output      │ │
│  │ Panel       │  │ Panel       │  │ Panel            │ │
│  └─────────────┘  └─────────────┘  └─────────────────┘ │
│  ┌─────────────────────────────────────────────────────┐│
│  │ Input Bar                                            ││
│  └─────────────────────────────────────────────────────┘│
├─────────────────────────────────────────────────────────┤
│                    AppKit / SwiftUI                     │
│  Window management, keyboard shortcuts, file dialogs     │
├─────────────────────────────────────────────────────────┤
│                 Swift ↔ Node.js Bridge                  │
│  (via XPC or child process stdin/stdout)                │
│  Swift owns the UI. Node.js owns the agent runtime.     │
├─────────────────────────────────────────────────────────┤
│              Node.js Agent Runtime (TypeScript)          │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────────┐  │
│  │ Runner   │ │ Memory   │ │ Tools    │ │ LLM        │  │
│  │ Package  │ │ Package  │ │ Package  │ │ Package    │  │
│  └──────────┘ └──────────┘ └──────────┘ └────────────┘  │
│  ┌──────────────────────────────────────────────────┐   │
│  │ Config Package                                    │   │
│  └──────────────────────────────────────────────────┘   │
├─────────────────────────────────────────────────────────┤
│              Swift App State (SwiftUI State)            │
│  Conversation state, panel visibility, current project  │
│  Memory search results, session list                     │
├─────────────────────────────────────────────────────────┤
│              Local File System                          │
│  ~/.lobs-companion/                                     │
│  ├── config.json                                        │
│  ├── sessions/                                          │
│  ├── memory/                                            │
│  └── projects/                                         │
└─────────────────────────────────────────────────────────┘
```

### Tauri ↔ Node.js Bridge

**Design decision: Separate processes, not a single process.**

Why:
- The agent runtime (TypeScript/Node.js) is CPU-intensive and I/O-heavy
- The React UI needs to stay responsive regardless of what the agent is doing
- We want the agent runtime to be swappable (could run it remotely)
- It keeps the React codebase clean of Node.js complexity

**Bridge protocol:**
- Tauri spawns the Node.js runtime as a child process
- Communication via JSON-RPC over a Unix domain socket at `~/.lobs-companion/run/agent.sock`
- Tauri sends: user messages, tool results, file contents, UI events
- Node.js sends: token stream, tool calls, status updates, session state
- The bridge is thin — just message serialization and deserialization
- Both sides maintain their own state; the bridge is the sync layer

### Data Flow

```
User types → Swift InputBar → Bridge → Node.js Agent
                                        ↓
                                  Agent Loop
                                  ↓    ↓    ↓
                              Tools Memory LLM
                                  ↓    ↓    ↓
                              Tool Output + Memory Updates
                                        ↓
Bridge ← Stream (tokens, tool calls, status)
  ↓
Swift updates Conversation Panel + Tool Output Panel
```

### File System Structure

```
~/.lobs-companion/
├── config.json              # User preferences (provider, shortcuts, UI prefs)
├── sessions/
│   ├── {session-id}/
│   │   ├── transcript.json  # Full message history
│   │   ├── context.json      # Project context at session start
│   │   └── state.json        # In-progress tool calls, agent state
├── memory/
│   ├── permanent.db         # SQLite — semantic memory index
│   ├── preferences.json      # LLM-inferred preferences
│   └── facts/               # Structured fact storage
└── projects/
    └── {project-id}/
        ├── context/         # AGENTS.md, README.md, etc.
        ├── facts.json       # Project-specific extracted facts
        └── state.json       # Last session state
```

---

## 7. Development Phases

### Phase 1: Foundation (Core loop, no Swift yet)
**Goal:** Get the agent runtime working end-to-end in the terminal first.

- [ ] Adapt `agentic/packages/runner` to be a standalone CLI tool
- [ ] Add session management to the runner (save/resume transcripts)
- [ ] Add memory extraction on session end
- [ ] Add project context detection (find AGENTS.md, README.md, etc.)
- [ ] Verify the full loop works: message → agent → tools → response

**Deliverable:** `npx companion run --project ~/paw/paw-hub` works in terminal.

### Phase 2: Tauri + React Shell (UI framework, no agent integration)
**Goal:** Build the window, panels, and input bar in React + Tauri. No backend yet.

- [ ] Set up Tauri project with React + TypeScript frontend
- [ ] Main window with three-panel layout
- [ ] Panel show/hide and resize with smooth animation
- [ ] Input bar with multi-line text, send button, keyboard shortcuts
- [ ] Command palette (⌘K)
- [ ] Session list in context panel
- [ ] macOS app lifecycle (launch, quit, window close)

**Deliverable:** A beautiful UI that does nothing yet. Every pixel correct.

### Phase 3: Bridge
**Goal:** Tauri + React talks to the Node.js runtime.

- [ ] Spawn Node.js runtime as child process from Tauri
- [ ] Unix socket connection (Rust `tokio` + `tokio-net`) for JSON-RPC
- [ ] Token streaming from Node.js to React UI
- [ ] Tool calls from Node.js → React (display + execute locally)
- [ ] File read/write from Tauri (no shell access from Node.js)
- [ ] Error handling and reconnection logic

**Deliverable:** The React app can run the agent and display its output.

### Phase 4: Memory System
**Goal:** Permanent memory that improves over time.

- [ ] SQLite-backed semantic memory (leverage `packages/memory`)
- [ ] Project context extraction (AGENTS.md, README.md, etc.)
- [ ] Post-session memory extraction
- [ ] Memory search in context panel
- [ ] Preference learning (LLM-inferred preferences stored and applied)

**Deliverable:** The app remembers things between sessions.

### Phase 5: Polish
**Goal:** Feels like a premium product.

- [ ] Full keyboard navigation
- [ ] File edit previews with accept/reject
- [ ] Terminal output panel for shell commands
- [ ] Search result display
- [ ] Thinking indicator
- [ ] Panel resize persistence
- [ ] App icon and window chrome
- [ ] Settings panel
- [ ] Session naming and tagging

### Phase 6+: Future Directions (not committed yet)
- Voice input
- Multi-monitor support (detach panels to separate windows)
- iOS companion app
- Team sessions (share a companion with collaborators)
- Plugin system for custom tools

---

## 8. Key Design Decisions

### Why Swift + Node.js, not pure Swift or pure JS?

**Pure Swift:** The agentic tool ecosystem (ripgrep, file operations, shell commands) is easier and more battle-tested in Node.js. Rewriting all of this in Swift would be months of work with no benefit.

**Pure JS (Electron, Tauri):** Rafe has explicitly built Swift apps before. A native macOS app feels better and has better access to macOS APIs. SwiftUI's declarative UI is also more productive for complex panel layouts than HTML/CSS.

**Conclusion:** Swift owns the presentation. Node.js owns the agent brain. Bridge them with a thin JSON-RPC layer.

### Why not a daemon / always-on background process?

The user's request is explicit: "only going to run when I run it." This is:
- Simpler to reason about (no background state to manage)
- More private (no agent running when you're not using it)
- More battery-friendly
- Easier to reason about session boundaries for memory

A background menu bar agent could be a future feature, but not the core product.

### Why not build on Claude Code directly?

Claude Code is a CLI tool designed for ephemeral terminal sessions. It's not architected for:
- Persistent UI across sessions
- Memory accumulation
- Custom UI panels and workflows

The `lobs-ai/agentic` packages give us a head start on the agent runtime while allowing full architectural control. We can borrow patterns from Claude Code (tool design, context management) without inheriting its constraints.

### Project context detection algorithm

When a session starts (or project changes):
1. Start from the current working directory (or user-specified project root)
2. Walk up the directory tree looking for a git repo root
3. From the git root, collect:
   - `AGENTS.md` (if exists)
   - `README.md` (first 200 lines)
   - `.github/CODEOWNERS` (if exists)
   - `.env.example` (variable names only, no values)
   - `package.json` / `Cargo.toml` / `go.mod` / `*.csproj` (for tech stack)
   - Last 10 git commits and current branch
4. Store this context in `sessions/{id}/context.json`
5. Feed it as system context to the agent on every message

### Memory extraction prompt

After each session, the AI runs this prompt over the transcript:

```
Review this session transcript and extract:
1. New facts learned about the project or user
2. Changes made (files created, edited, deleted)
3. Preferences or working style patterns you observed
4. Any tasks deferred or open
5. Anything worth remembering for future sessions

Format as JSON with fields: facts[], changes[], preferences[], open_tasks[], notes
```

Extracted data is written to permanent memory and project memory.

---

## 9. Dependencies

### Node.js / TypeScript (Agent Runtime)

```
# From agentic packages (already seeded)
@companion/config    — configuration management
@companion/llm       — model client abstraction
@companion/memory    — semantic memory with SQLite
@companion/runner    — agent loop and session management
@companion/tools     — file system, shell, search tools

# New additions
ws                 — WebSocket for potential remote runtime
dotenv             — local .env for development
chalk              — terminal color output (for Phase 1 dev)
```

### Tauri / React / Rust

```
# Frontend
React           — UI framework
TypeScript      — type-safe JavaScript
Zustand         — state management
Tailwind CSS    — utility-first styling

# Native shell
Tauri           — Rust-based native macOS app
Rust            — native integration (socket, menu, shortcuts)
tokio           — async runtime for Unix socket bridge
```

---

## 10. Resolved Decisions and Open Questions

### Resolved

**Tool confirmation (was Q1).** The Node runtime classifies each tool call and emits `requires_confirmation: bool` in the `tool_call` bridge message. Swift renders the confirm/reject UI and returns the decision. Swift does not inspect tool semantics — classification stays in the agent layer where the tool registry lives.

**Context window policy v1 (was Q2).** Keep the last 20 turns verbatim. Older turns are collapsed into a rolling summary, regenerated every 10 turns. Pinned context (AGENTS.md, project metadata, recent git state) always sits in the system prompt and is never summarized. Permanent memory is pulled in on demand via search, not prepended. Revisit after Phase 4 with real session data.

**Session organization v1 (was Q4).** Flat list, sorted by last-active. Auto-name format: `{project-slug}-{YYYYMMDD}-{shortHash}`. User-editable title defaults to the first user message, truncated. Free-form optional tags. Context panel surfaces three views: recent (7 days), by project (grouped), all (searchable). No folders, no hierarchy.

**API key storage (was Q6).** Keys live in `~/.lobs-companion/keys.json`, chmod 600, as plain JSON:

```json
{ "anthropic": "sk-...", "openai": "...", "openrouter": "..." }
```

The Node runtime reads this file directly at startup — no Swift ↔ Node round-trip, no Keychain, no XPC. Simpler for Phase 1 and matches the single-user local-only threat model. If the threat model changes (e.g., shared machine, sync across devices), migrate to Keychain later.

### Still open

**LM Studio integration.** Auto-detect a running LM Studio instance and offer it as a provider. Nice-to-have for offline use. Defer to post-Phase 5.

**Memory storage escalation.** SQLite + JSON is enough for v1. A graph layer for fact relationships may be worth it later but is not needed to ship.

**Crash recovery detail.** Transcript is appended as JSONL per turn so Swift can replay on relaunch. Still open: whether in-flight tool calls at crash time should resume, prompt the user, or be discarded. Default to discard for now.

---

*This is a living document. Update it as decisions are made and architecture evolves.*
