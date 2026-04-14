# App

This directory is reserved for the Swift macOS application (Phase 2+).

For the full implementation plan, see [../IMPLEMENTATION.md](../IMPLEMENTATION.md).

## Current Status

Pre-M1. The Swift app has not been started yet. The team is focused on:

1. **M0** — Repo hygiene (current)
2. **M1** — Runtime CLI (terminal loop, TypeScript agent runtime)
3. **M2** — Session persistence
4. **M3** — Memory extraction
5. **M4** — Bridge daemon mode (Unix socket JSON-RPC)

The Swift app (M5-M8) will be built only after the agent runtime is proven end-to-end.

## Architecture

```
Swift App (UI) ←→ Node.js Runtime (Agent Brain)
                    ↓
              @companion/*
              (config, llm, memory, runner, tools)
```

Swift spawns the Node.js runtime as a child process and communicates via
JSON-RPC over a Unix domain socket at `~/.lobs-companion/run/agent.sock`.
