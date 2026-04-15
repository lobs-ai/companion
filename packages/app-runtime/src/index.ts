#!/usr/bin/env node

/**
 * @companion/runtime — Lobs Companion CLI runtime
 *
 * Entry point: companion-runtime --project <path>
 *              companion-runtime --resume <session-id>
 *
 * Features:
 * - Session persistence (M2)
 * - Keys from ~/.lobs-companion/keys.json
 * - Project context (AGENTS.md, README.md, git state)
 * - Tool execution with progress display
 */

import { readFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { homedir } from "node:os";
import { execSync } from "node:child_process";
import { loadKeyConfig } from "@agentic/config";
import { parseModelString, type ContentBlock, type ToolUseBlock, type LLMMessage, type ToolDefinition } from "@agentic/llm";
import { createResilientClient, type LLMClient, type LLMResponse } from "@agentic/llm";
import { registerTool, getToolDefinitions, getHookRegistry, resetHookRegistry, type ToolExecutor, type ProgressUpdate } from "@agentic/runner";
import {
  ALL_TOOLS,
  executeTool as executeToolByName,
  type ToolExecutorResult,
} from "@agentic/tools";
import {
  createSession,
  appendTurn,
  updateSessionState,
  loadSession,
  loadTranscript,
  buildResumableMessages,
  listSessions,
  type SessionContext,
  type SessionState,
  type TurnRecord,
} from "./session.js";
import {
  searchMemories,
  runMemoryExtraction,
  findOrphanedSessions,
} from "./memory.js";

const COMPANION_HOME = resolve(homedir(), ".lobs-companion");

function loadKeys() {
  const configDir = resolve(COMPANION_HOME);
  return loadKeyConfig({ configDir, silent: false, injectEnv: true });
}

interface ProjectContext {
  projectPath: string;
  agentsMd: string | null;
  readmeMd: string | null;
  gitBranch: string | null;
  gitStatus: string | null;
  gitLog: string | null;
}

function loadProjectContext(projectPath: string): ProjectContext {
  const context: ProjectContext = {
    projectPath,
    agentsMd: null,
    readmeMd: null,
    gitBranch: null,
    gitStatus: null,
    gitLog: null,
  };

  const agentsPath = join(projectPath, "AGENTS.md");
  if (existsSync(agentsPath)) {
    try {
      context.agentsMd = readFileSync(agentsPath, "utf-8");
    } catch {
      // ignore
    }
  }

  const readmePath = join(projectPath, "README.md");
  if (existsSync(readmePath)) {
    try {
      const content = readFileSync(readmePath, "utf-8");
      context.readmeMd = content.split("\n").slice(0, 200).join("\n");
    } catch {
      // ignore
    }
  }

  try {
    try {
      const branch = execSync("git branch --show-current", {
        cwd: projectPath,
        encoding: "utf-8",
        timeout: 5000,
      }).trim();
      context.gitBranch = branch || "(detached)";
    } catch {
      context.gitBranch = null;
    }

    try {
      const status = execSync("git status --short", {
        cwd: projectPath,
        encoding: "utf-8",
        timeout: 5000,
      }).trim();
      context.gitStatus = status || "(clean)";
    } catch {
      context.gitStatus = null;
    }

    try {
      const log = execSync("git log --oneline -10", {
        cwd: projectPath,
        encoding: "utf-8",
        timeout: 5000,
      }).trim();
      context.gitLog = log || null;
    } catch {
      context.gitLog = null;
    }
  } catch {
    // git not available
  }

  return context;
}

function buildSystemPrompt(context: ProjectContext): string {
  const lines: string[] = [
    "You are a skilled AI assistant collaborating with the user in their local development environment.",
    "",
  ];

  if (context.agentsMd) {
    lines.push("## Project AGENTS.md", "", context.agentsMd, "");
  }

  if (context.readmeMd) {
    lines.push("## Project README.md", "", context.readmeMd, "");
  }

  if (context.gitBranch || context.gitStatus || context.gitLog) {
    lines.push("## Git State");
    if (context.gitBranch) {
      lines.push(`Current branch: ${context.gitBranch}`);
    }
    if (context.gitStatus) {
      lines.push(`Status:\n${context.gitStatus}`);
    }
    if (context.gitLog) {
      lines.push(`Recent commits:\n${context.gitLog}`);
    }
    lines.push("");
  }

  lines.push(
    "## Working Context",
    `Project: ${context.projectPath}`,
    "You have access to tools for reading, writing, editing files, running shell commands, and searching code.",
    "Use tools to inspect the codebase before making changes.",
    "When work is complete, summarize what was done."
  );

  return lines.join("\n");
}

function normalizeToolResult(result: ToolExecutorResult): { output: string; isError?: boolean } {
  if (typeof result === "string") {
    return { output: result };
  }
  return { output: result.result, isError: result.sideEffects ? undefined : false };
}

function registerTools() {
  for (const tool of ALL_TOOLS) {
    const def = tool.definition;
    registerTool(def.name, {
      definition: def as unknown as ToolDefinition,
      execute: async (params, cwd) => {
        const result = await tool.executor(params, cwd);
        const normalized = normalizeToolResult(result);
        return { output: normalized.output, isError: normalized.isError };
      },
    });
  }

  registerTool("memory_search", {
    definition: {
      name: "memory_search",
      description: "Search the agent's permanent memory for relevant past facts, preferences, or learnings. Use this to recall information from previous sessions.",
      input_schema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Search query to find relevant memories",
          },
          project_only: {
            type: "boolean",
            description: "If true, only search project-specific memories (not general user preferences)",
          },
          limit: {
            type: "number",
            description: "Maximum number of results to return",
          },
        },
        required: ["query"],
      },
    },
    execute: async (params, _cwd) => {
      const query = String(params.query ?? "");
      const projectOnly = Boolean(params.project_only ?? false);
      const limit = Number(params.limit ?? 10);

      if (!query) {
        return { output: "Error: query is required", isError: true };
      }

      try {
        const results = await searchMemories(query, projectOnly, limit);
        if (results.length === 0) {
          return { output: "No memories found matching that query." };
        }

        const formatted = results
          .map((r, i) => `${i + 1}. [${r.memoryType}] ${r.title}\n   ${r.content}\n   confidence: ${(r.confidence * 100).toFixed(0)}%`)
          .join("\n\n");

        return { output: `Found ${results.length} memories:\n\n${formatted}` };
      } catch (err) {
        return { output: `Memory search failed: ${err instanceof Error ? err.message : String(err)}`, isError: true };
      }
    },
  });
}

interface TurnTracker {
  userMessage: string;
  assistantMessage: string;
  toolCalls: Array<{ name: string; input: Record<string, unknown> }>;
  toolResults: Array<{ name: string; output: string; error?: boolean }>;
}

async function runSession(
  session: SessionContext,
  initialMessages: LLMMessage[],
  lastTurn: number,
) {
  const keys = loadKeys();

  if (!keys.anthropic?.keys[0]?.key && !keys.openai?.keys[0]?.key) {
    console.error("Error: No API keys found.");
    console.error(`Please add your API key to ${COMPANION_HOME}/keys.json`);
    process.exit(1);
  }

  const parsed = parseModelString(session.model);
  const hasAnthropic = !!keys.anthropic?.keys[0]?.key;
  const hasOpenAI = !!keys.openai?.keys[0]?.key;

  let model = session.model;
  if (parsed.provider === "anthropic" && !hasAnthropic) {
    if (hasOpenAI) {
      console.error("Warning: Anthropic key not found, falling back to OpenAI");
      model = session.model.replace("anthropic/", "openai/");
    }
  } else if (parsed.provider === "openai" && !hasOpenAI) {
    if (hasAnthropic) {
      console.error("Warning: OpenAI key not found, falling back to Anthropic");
      model = session.model.replace("openai/", "anthropic/");
    }
  }

  const llm = createResilientClient(model);
  const toolDefs = getToolDefinitions([
    "read",
    "write",
    "edit",
    "exec",
    "ls",
    "grep",
    "glob",
    "find_files",
    "memory_search",
  ]) as unknown as ToolDefinition[];

  const messages: LLMMessage[] = [...initialMessages];
  let currentTurn = lastTurn;

  const readline = await import("node:readline");
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: "\n> ",
  });

  rl.prompt();

  rl.on("line", async (line) => {
    const userMessage = line.trim();
    if (!userMessage) {
      rl.prompt();
      return;
    }

    currentTurn++;
    process.stderr.write("\n");

    const tracker: TurnTracker = {
      userMessage,
      assistantMessage: "",
      toolCalls: [],
      toolResults: [],
    };

    messages.push({ role: "user", content: userMessage });

    try {
      const response = await runTurn(llm, messages, session.systemPrompt, toolDefs, tracker, session.projectPath);

      if (response.stopReason === "end_turn" || response.stopReason === "stop") {
        const textBlock = response.content.find(
          (b: ContentBlock) => b.type === "text",
        ) as { type: "text"; text: string } | undefined;
        tracker.assistantMessage = textBlock?.text ?? "";
      } else {
        tracker.assistantMessage = "(No text response)";
      }

      messages.push({ role: "assistant", content: tracker.assistantMessage });

      process.stdout.write(`\n${tracker.assistantMessage}\n`);

      appendTurn(
        session.sessionDir,
        currentTurn,
        tracker.userMessage,
        tracker.assistantMessage,
        tracker.toolCalls,
        tracker.toolResults,
      );

      updateSessionState(session.sessionDir, {
        sessionId: session.sessionId,
        currentTurn,
        lastActivity: new Date().toISOString(),
        messages,
      });
    } catch (err) {
      process.stdout.write(
        `\n[Error] ${err instanceof Error ? err.message : String(err)}\n`,
      );
      currentTurn--;
    }

    process.stderr.write(`\n[Turn: ${currentTurn}]`);
    rl.prompt();
  });

  rl.on("close", async () => {
    process.stderr.write("\nSaving session...\n");
    try {
      await runMemoryExtraction(session);
    } catch (err) {
      console.error("[memory] Extraction failed:", err instanceof Error ? err.message : String(err));
    }
    process.stderr.write("\nGoodbye!\n");
    process.exit(0);
  });
}

async function runTurn(
  llm: LLMClient,
  messages: LLMMessage[],
  systemPrompt: string,
  toolDefs: ToolDefinition[],
  tracker: TurnTracker,
  cwd: string,
): Promise<LLMResponse> {
  const MAX_TOKENS = 16384;
  const TOOL_TIMEOUT_MS = 5 * 60_000;

  while (true) {
    const response = await llm.createMessage({
      model: "",
      system: systemPrompt,
      messages,
      tools: toolDefs,
      maxTokens: MAX_TOKENS,
    });

    const toolUseBlocks = response.content.filter(
      (b: ContentBlock): b is ToolUseBlock => b.type === "tool_use",
    );

    if (toolUseBlocks.length === 0) {
      return response;
    }

    const toolResults: Array<{
      toolUseId: string;
      name: string;
      content: string;
      is_error?: boolean;
    }> = [];

    for (const block of toolUseBlocks) {
      const toolUseId = block.id ?? "";
      const toolName = block.name ?? "";
      const toolInput = (block.input ?? {}) as Record<string, unknown>;

      tracker.toolCalls.push({ name: toolName, input: toolInput });
      process.stderr.write(`\n[tool: ${toolName}]\n`);

      try {
        const result = await Promise.race([
          executeToolByName(toolName, toolInput, cwd),
          new Promise<never>((_, reject) =>
            setTimeout(
              () => reject(new Error("Tool execution timed out")),
              TOOL_TIMEOUT_MS,
            ),
          ),
        ]);
        const normalized = normalizeToolResult(result);
        toolResults.push({
          toolUseId,
          name: toolName,
          content: normalized.output,
          is_error: normalized.isError,
        });
        tracker.toolResults.push({
          name: toolName,
          output: normalized.output,
          error: normalized.isError,
        });
        process.stdout.write(`\n--- tool result ---\n${normalized.output}\n--- end result ---\n`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        toolResults.push({
          toolUseId,
          name: toolName,
          content: `Tool error: ${msg}`,
          is_error: true,
        });
        tracker.toolResults.push({
          name: toolName,
          output: `Tool error: ${msg}`,
          error: true,
        });
        process.stdout.write(`\n--- tool error ---\n${msg}\n--- end error ---\n`);
      }
    }

    const toolResultMessages = toolResults.map((r) => ({
      type: "tool_result" as const,
      tool_use_id: r.toolUseId,
      content: r.content,
      is_error: r.is_error,
    }));

    messages.push({
      role: "user",
      content: [
        ...toolResultMessages,
        {
          type: "text" as const,
          text: "You have fresh tool results. Use these to decide the next concrete step.",
        },
      ],
    });
  }
}

async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args[0] === "--help" || args[0] === "-h") {
    console.error("Usage: companion-runtime --project <path>");
    console.error("       companion-runtime --resume <session-id>");
    console.error("       companion-runtime --daemon [--socket <path>]");
    console.error("");
    console.error("Options:");
    console.error("  --project <path>   Project directory to work in");
    console.error("  --resume <id>      Resume an existing session");
    console.error("  --list            List all sessions");
    console.error("  --daemon          Run as daemon listening on Unix socket");
    console.error("  --socket <path>   Unix socket path (default: ~/.lobs-companion/run/agent.sock)");
    console.error("  --help, -h        Show this help message");
    process.exit(1);
  }

  if (args[0] === "--daemon") {
    const { startDaemon } = await import("./daemon.js");
    let socketPath: string | undefined;
    for (let i = 1; i < args.length; i++) {
      if (args[i] === "--socket" && i + 1 < args.length) {
        socketPath = args[i + 1];
        i++;
      }
    }
    if (socketPath) {
      process.env.COMPANION_SOCKET = socketPath;
    }
    console.error("Starting daemon mode...");
    await startDaemon();
    console.error("ready");
    return;
  }

  if (args[0] === "--task-daemon") {
    const { startTaskDaemon } = await import("./task-daemon.js");
    let socketPath: string | undefined;
    for (let i = 1; i < args.length; i++) {
      if (args[i] === "--socket" && i + 1 < args.length) {
        socketPath = args[i + 1];
        i++;
      }
    }
    if (socketPath) process.env.COMPANION_TASK_SOCKET = socketPath;
    console.error("Starting task daemon...");
    await startTaskDaemon();
    console.error("ready");
    return;
  }

  if (args[0] === "--list") {
    const sessions = listSessions();
    if (sessions.length === 0) {
      console.log("No sessions found.");
    } else {
      console.log("Sessions:");
      for (const s of sessions) {
        console.log(`  ${s.sessionId}`);
        console.log(`    Project: ${s.context.projectPath}`);
        console.log(`    Started: ${s.context.startTime}`);
        console.log(`    Model: ${s.context.model}`);
        console.log();
      }
    }
    process.exit(0);
  }

  let projectPath = process.cwd();
  let resumeSessionId: string | null = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--project" && i + 1 < args.length) {
      projectPath = resolve(args[i + 1]);
      i++;
    } else if (args[i] === "--resume" && i + 1 < args.length) {
      resumeSessionId = args[i + 1];
      i++;
    }
  }

  if (!existsSync(projectPath)) {
    console.error(`Error: Project path does not exist: ${projectPath}`);
    process.exit(1);
  }

  resetHookRegistry();
  registerTools();

  if (!resumeSessionId) {
    const orphaned = findOrphanedSessions();
    if (orphaned.length > 0) {
      console.error(`[Warning] Found ${orphaned.length} orphaned session(s) from previous crashes:`);
      for (const s of orphaned) {
        console.error(`  - ${s.sessionId} (project: ${s.projectPath})`);
      }
      console.error("Run with --resume <session-id> to recover or start fresh with --project");

      for (const s of orphaned) {
        try {
          console.error(`[Recovery] Extracting memories from orphaned session: ${s.sessionId}`);
          await runMemoryExtraction(s);
        } catch (err) {
          console.error(`[Recovery] Failed:`, err instanceof Error ? err.message : String(err));
        }
      }
    }
  }

  let session: SessionContext;
  let initialMessages: LLMMessage[] = [];
  let lastTurn = 0;

  if (resumeSessionId) {
    const loaded = loadSession(resumeSessionId);
    if (!loaded) {
      console.error(`Error: Session not found: ${resumeSessionId}`);
      process.exit(1);
    }

    session = loaded;
    const transcript = loadTranscript(session.sessionDir);
    const built = buildResumableMessages(transcript);
    initialMessages = built.messages;
    lastTurn = built.lastTurn;

    console.error(`[Resuming session: ${session.sessionId}]`);
    console.error(`Project: ${session.projectPath}`);
    console.error(`Previous turns: ${lastTurn}`);
    console.error(`---`);
  } else {
    const context = loadProjectContext(projectPath);
    const systemPrompt = buildSystemPrompt(context);
    const model = process.env.MODEL ?? "anthropic/claude-sonnet-4-20250514";

    session = createSession(projectPath, model, systemPrompt);

    console.error(`[New session: ${session.sessionId}]`);
    console.error(`Project: ${projectPath}`);
    console.error(`Model: ${model}`);
    console.error(`Context loaded: AGENTS.md=${!!context.agentsMd}, README.md=${!!context.readmeMd}`);
    console.error(`---`);
  }

  console.error("Type your message and press Enter. Ctrl+C to exit.");

  await runSession(session, initialMessages, lastTurn);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
