# Lobs Companion

A personal AI collaborator that lives on your Mac. Deeply contextual, permanently memorable, and built to work the way you do.

Unlike cloud-hosted agents, Lobs Companion runs locally — fast, private, and fully yours. It knows your projects, your preferences, your voice. It's the difference between an AI that answers questions and an AI that actually works alongside you.

## What It Does

- **Persistent memory** — Remembers your projects, preferences, and working patterns across sessions
- **Project-aware** — Automatically reads AGENTS.md, README.md, and your git history
- **Bidirectional editing** — You edit files, the AI edits files, you both see the results
- **Tool-augmented** — File ops, shell commands, grep, glob, web search — all with confirmation guards
- **Beautiful native UI** — Dark glass aesthetic, three-panel layout, keyboard-first navigation

## Architecture

```
┌─────────────────────────────────────────────────────┐
│              Tauri + React App (macOS)               │
│                                                     │
│  Context Panel  │  Conversation  │  Tool Output     │
│       ←         │    Panel       │       →          │
│                 │                │                  │
│  [Input Bar — always visible]                       │
├─────────────────────────────────────────────────────┤
│              Tauri (Rust)                            │
│  Window management, keyboard shortcuts, menu bar    │
│  Unix domain socket bridge                         │
├─────────────────────────────────────────────────────┤
│           Node.js Agent Runtime                      │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────┐ │
│  │ Runner   │ │ Memory   │ │ Tools    │ │ LLM    │ │
│  └──────────┘ └──────────┘ └──────────┘ └────────┘ │
│  Config Package                                     │
└─────────────────────────────────────────────────────┘
```

React owns the UI. Node.js owns the brain. They communicate via JSON-RPC over a Unix domain socket.

## Packages

| Package | Description |
|---------|-------------|
| `@companion/config` | Config loading, model tiers, key resolution |
| `@companion/llm` | Provider abstraction (Anthropic, OpenAI, LM Studio) |
| `@companion/memory` | SQLite + file-backed memory with semantic search |
| `@companion/runner` | Agent loop, hooks, subagents |
| `@companion/tools` | File ops, shell, search |
| `@companion/app-runtime` | CLI runtime + daemon mode with socket bridge |

## Quick Start

```bash
# Bootstrap your ~/.lobs-companion directory
npm run bootstrap

# Add your API keys
# Edit ~/.lobs-companion/keys.json:
# { "anthropic": "sk-..." }

# Run a session in the terminal
npm run daemon -- --project ~/path/to/your/project

# Or launch the full macOS app
npm run dev
```

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| ⌘K | Open command palette |
| ⌘Enter | Send message |
| ⌘B | Toggle context panel |
| ⌘J | Toggle tool output panel |
| ⌘/ | Toggle command mode |
| ⌘[ / ⌘] | Navigate messages |
| Esc | Cancel / close |

## Memory System

Three layers work together:

1. **Session** — Full transcript of the current session, lost on close
2. **Project** — Per-repo facts, tech stack, conventions, extracted from AGENTS.md and activity
3. **Permanent** — Global preferences and learnings, persisted across all sessions

After each session, the AI extracts key facts, changes, and preferences — so the next session picks up where it left off.

## Development

```bash
# Build all packages
npm run build

# Type check
npm run typecheck

# Run the daemon directly
cd packages/app-runtime && node dist/index.js --daemon --socket /tmp/test.sock

# Build the macOS app
npm run swift:build
```

## Status

M1–M4 complete. M5 (Tauri + React shell) in progress.

See [SPEC.md](./SPEC.md) for design details and [IMPLEMENTATION.md](./IMPLEMENTATION.md) for milestone definitions.

## License

MIT — see [LICENSE.txt](./LICENSE.txt).
