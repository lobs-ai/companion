/**
 * Bridge daemon — Unix socket server implementing the JSON-RPC bridge protocol.
 *
 * Implements the bridge protocol from AGENTS.md:
 * - Swift → Node: user_message, tool_result, confirm_tool, cancel, set_project, shutdown
 * - Node → Swift: token, tool_call (requires_confirmation), tool_output, status, error, session_state
 */

import { createServer, type Socket } from "node:net";
import { unlinkSync, writeFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { homedir } from "node:os";
import { randomBytes } from "node:crypto";
import { parseModelString, type ContentBlock, type ToolUseBlock, type LLMMessage, type ToolDefinition } from "@agentic/llm";
import { createResilientClient, type LLMClient, type LLMResponse } from "@agentic/llm";
import { registerTool, getToolDefinitions, resetHookRegistry, type ToolExecutor } from "@agentic/runner";
import {
  ALL_TOOLS,
  executeTool as executeToolByName,
  type ToolExecutorResult,
} from "@agentic/tools";
import { loadKeyConfig } from "@agentic/config";
import {
  createSession,
  appendTurn,
  updateSessionState,
  loadSession,
  loadTranscript,
  buildResumableMessages,
  listSessions,
  type SessionContext,
} from "./session.js";
import {
  searchMemories,
  runMemoryExtraction,
  findOrphanedSessions,
} from "./memory.js";
import {
  BridgeProtocol,
  classifyToolCall,
  type SwiftToNodeMessage,
  type NodeToSwiftMessage,
} from "./bridge-protocol.js";

const COMPANION_HOME = resolve(homedir(), ".lobs-companion");
const RUN_DIR = join(COMPANION_HOME, "run");
const SOCKET_PATH = process.env.COMPANION_SOCKET ?? join(RUN_DIR, "agent.sock");

interface PendingTool {
  requestId: string;
  toolUseId: string;
  name: string;
  input: Record<string, unknown>;
  resolve: (output: { output: string; isError?: boolean }) => void;
  reject: (err: Error) => void;
}

interface InFlightRequest {
  requestId: string;
  cancelled: boolean;
  abortController: { aborted: boolean };
}

export class BridgeDaemon {
  private protocol = new BridgeProtocol();
  private server = createServer();
  private client: Socket | null = null;
  private session: SessionContext | null = null;
  private messages: LLMMessage[] = [];
  private currentTurn = 0;
  private currentRequestId: string | null = null;
  private inFlightRequest: InFlightRequest | null = null;
  private pendingTools = new Map<string, PendingTool>();
  private llm: LLMClient | null = null;
  private model = "anthropic/claude-sonnet-4-20250514";
  private projectPath = "";

  constructor() {
    this.setupProtocol();
    this.server.on("connection", (socket) => this.handleConnection(socket));
  }

  private setupProtocol(): void {
    this.protocol.on("message", (msg: SwiftToNodeMessage) => {
      this.handleMessage(msg).catch((err) => {
        console.error("[bridge] Error handling message:", err);
        this.sendError(-32603, String(err));
      });
    });

    this.protocol.on("send", (msg: NodeToSwiftMessage) => {
      this.send(msg);
    });

    this.protocol.on("error", (err: { code: number; message: string }) => {
      console.error("[bridge] Protocol error:", err.message);
    });
  }

  private send(msg: NodeToSwiftMessage): void {
    if (!this.client) return;
    try {
      this.client.write(this.protocol.buildMessage(msg));
    } catch (err) {
      console.error("[bridge] Send error:", err);
    }
  }

  private sendNotification(msg: Omit<NodeToSwiftMessage, "params"> & { params: Record<string, unknown> }): void {
    if (!this.client) return;
    try {
      const line = JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n";
      this.client.write(line);
    } catch (err) {
      console.error("[bridge] Send error:", err);
    }
  }

  private sendError(code: number, message: string): void {
    this.send({ type: "error", params: { code, message } });
  }

  private handleConnection(socket: Socket): void {
    this.client = socket;
    console.error("[bridge] Client connected");

    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      let newline: number;
      while ((newline = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.trim()) {
          this.protocol.parseIncoming(line);
        }
      }
    });

    socket.on("close", () => {
      console.error("[bridge] Client disconnected");
      this.client = null;
    });

    socket.on("error", (err) => {
      console.error("[bridge] Socket error:", err);
    });
  }

  private async handleMessage(msg: SwiftToNodeMessage): Promise<void> {
    switch (msg.type) {
      case "shutdown":
        await this.handleShutdown();
        break;
      case "set_project":
        await this.handleSetProject(msg.params.projectPath);
        break;
      case "user_message":
        await this.handleUserMessage(msg.params.message, msg.params.requestId);
        break;
      case "tool_result":
        await this.handleToolResult(msg.params.requestId, msg.params.toolUseId, msg.params.output, msg.params.isError);
        break;
      case "confirm_tool":
        await this.handleConfirmTool(msg.params.requestId, msg.params.approved);
        break;
      case "cancel":
        await this.handleCancel(msg.params.requestId);
        break;
    }
  }

  private async handleShutdown(): Promise<void> {
    console.error("[bridge] Shutdown requested");
    if (this.session && this.messages.length > 0) {
      try {
        await runMemoryExtraction(this.session);
      } catch (err) {
        console.error("[bridge] Memory extraction failed:", err);
      }
    }
    this.server.close(() => {
      process.exit(0);
    });
  }

  private async handleSetProject(projectPath: string): Promise<void> {
    this.projectPath = projectPath;

    if (!existsSync(RUN_DIR)) {
      require("node:fs").mkdirSync(RUN_DIR, { recursive: true });
    }

    const keys = loadKeys();
    this.model = pickModel(keys);

    resetHookRegistry();
    registerAllTools();

    if (this.session) {
      const sessionId = this.session.sessionId;
      if (existsSync(join(COMPANION_HOME, "sessions", sessionId))) {
        const orphaned = findOrphanedSessions();
        const currentSession = orphaned.find((s) => s.sessionId === sessionId);
        if (currentSession) {
          try {
            await runMemoryExtraction(currentSession);
          } catch (err) {
            console.error("[bridge] Orphaned session recovery failed:", err);
          }
        }
      }
    }

    const systemPrompt = buildSystemPrompt(projectPath);
    this.session = createSession(projectPath, this.model, systemPrompt);
    this.messages = [];
    this.currentTurn = 0;

    this.send({
      type: "session_state",
      params: {
        sessionId: this.session.sessionId,
        currentTurn: 0,
        lastActivity: this.session.startTime,
      },
    });

    console.error(`[bridge] Project set: ${projectPath}, session: ${this.session.sessionId}`);
  }

  private async handleUserMessage(message: string, requestId: string): Promise<void> {
    if (!this.session) {
      this.sendError(-32000, "No project set. Send set_project first.");
      return;
    }

    this.currentRequestId = requestId;
    this.currentTurn++;

    this.inFlightRequest = {
      requestId,
      cancelled: false,
      abortController: { aborted: false },
    };

    this.messages.push({ role: "user", content: message });

    this.send({ type: "status", params: { status: "thinking", requestId } });

    try {
      const response = await runAgentTurn(
        this.llm!,
        this.messages,
        this.session.systemPrompt,
        getToolDefinitions([
          "read",
          "write",
          "edit",
          "exec",
          "ls",
          "grep",
          "glob",
          "find_files",
          "memory_search",
        ]) as unknown as ToolDefinition[],
        this.projectPath,
        (msg) => this.send(msg),
        () => this.inFlightRequest?.cancelled ?? false,
      );

      if (this.inFlightRequest?.cancelled) {
        this.send({ type: "status", params: { status: "cancelled", requestId } });
        return;
      }

      this.messages.push({ role: "assistant", content: response });

      appendTurn(
        this.session.sessionDir,
        this.currentTurn,
        message,
        response,
        [],
        [],
      );

      updateSessionState(this.session.sessionDir, {
        sessionId: this.session.sessionId,
        currentTurn: this.currentTurn,
        lastActivity: new Date().toISOString(),
        messages: this.messages,
      });

      this.send({ type: "status", params: { status: "complete", requestId } });
    } catch (err) {
      if (this.inFlightRequest?.cancelled) {
        this.send({ type: "status", params: { status: "cancelled", requestId } });
      } else {
        this.send({ type: "status", params: { status: "error", requestId, message: String(err) } });
      }
    } finally {
      this.currentRequestId = null;
      this.inFlightRequest = null;
    }
  }

  private async handleToolResult(requestId: string, toolUseId: string, output: string, isError?: boolean): Promise<void> {
    const pending = this.pendingTools.get(toolUseId);
    if (pending) {
      this.pendingTools.delete(toolUseId);
      pending.resolve({ output, isError });
    }
  }

  private async handleConfirmTool(requestId: string, approved: boolean): Promise<void> {
    for (const [toolUseId, pending] of this.pendingTools) {
      if (pending.requestId === requestId) {
        this.pendingTools.delete(toolUseId);
        if (approved) {
          pending.resolve({ output: "Approved by user" });
        } else {
          pending.reject(new Error("Tool execution denied by user"));
        }
        break;
      }
    }
  }

  private async handleCancel(requestId: string): Promise<void> {
    if (this.currentRequestId === requestId && this.inFlightRequest) {
      this.inFlightRequest.cancelled = true;
      this.inFlightRequest.abortController.aborted = true;
    }
  }

  async start(): Promise<void> {
    if (existsSync(SOCKET_PATH)) {
      unlinkSync(SOCKET_PATH);
    }

    writeFileSync(join(RUN_DIR, "agent.pid"), String(process.pid));

    return new Promise((resolve) => {
      this.server.listen(SOCKET_PATH, () => {
        console.error(`[bridge] Daemon listening on ${SOCKET_PATH}`);
        resolve();
      });
    });
  }
}

function loadKeys() {
  return loadKeyConfig({ configDir: COMPANION_HOME, silent: true, injectEnv: true });
}

function pickModel(keys: ReturnType<typeof loadKeys>): string {
  if (keys.anthropic?.keys[0]?.key) {
    return "anthropic/claude-sonnet-4-20250514";
  }
  if (keys.openai?.keys[0]?.key) {
    return "openai/gpt-4o";
  }
  return "anthropic/claude-sonnet-4-20250514";
}

function buildSystemPrompt(projectPath: string): string {
  return `You are a skilled AI assistant collaborating with the user in their local development environment.

Project: ${projectPath}
You have access to tools for reading, writing, editing files, running shell commands, searching code, and memory.

Use tools to inspect the codebase before making changes.
When work is complete, summarize what was done.
When you need to remember something from a previous session, use memory_search.`;
}

function normalizeToolResult(result: ToolExecutorResult): { output: string; isError?: boolean } {
  if (typeof result === "string") {
    return { output: result };
  }
  return { output: result.result, isError: result.sideEffects ? undefined : false };
}

function registerAllTools(): void {
  for (const tool of ALL_TOOLS) {
    registerTool(tool.definition.name, {
      definition: tool.definition as unknown as ToolDefinition,
      execute: async (params, cwd) => {
        const result = await tool.executor(params, cwd);
        return normalizeToolResult(result);
      },
    });
  }

  registerTool("memory_search", {
    definition: {
      name: "memory_search",
      description: "Search the agent's permanent memory for relevant past facts, preferences, or learnings.",
      input_schema: {
        type: "object",
        properties: {
          query: { type: "string" },
          project_only: { type: "boolean" },
          limit: { type: "number" },
        },
        required: ["query"],
      },
    },
    execute: async (params, _cwd) => {
      const query = String(params.query ?? "");
      const projectOnly = Boolean(params.project_only ?? false);
      const limit = Number(params.limit ?? 10);
      const results = await searchMemories(query, projectOnly, limit);
      if (results.length === 0) {
        return { output: "No memories found." };
      }
      return {
        output: results
          .map((r, i) => `${i + 1}. [${r.memoryType}] ${r.title}\n   ${r.content}`)
          .join("\n\n"),
      };
    },
  });
}

async function runAgentTurn(
  llm: LLMClient,
  messages: LLMMessage[],
  systemPrompt: string,
  toolDefs: ToolDefinition[],
  cwd: string,
  send: (msg: NodeToSwiftMessage) => void,
  isCancelled: () => boolean,
): Promise<string> {
  const MAX_TOKENS = 16384;
  const TOOL_TIMEOUT_MS = 5 * 60_000;

  while (true) {
    if (isCancelled()) throw new Error("Cancelled");

    const response = await llm.createMessage({
      model: "",
      system: systemPrompt,
      messages,
      tools: toolDefs,
      maxTokens: MAX_TOKENS,
    });

    if (isCancelled()) throw new Error("Cancelled");

    const textBlocks = response.content.filter((b: ContentBlock) => b.type === "text") as Array<{ type: "text"; text: string }>;
    for (const block of textBlocks) {
      send({ type: "token", params: { requestId: "", text: block.text } });
    }

    const toolUseBlocks = response.content.filter((b: ContentBlock): b is ToolUseBlock => b.type === "tool_use");

    if (toolUseBlocks.length === 0) {
      const output = textBlocks.map((b) => b.text).join("");
      return output;
    }

    for (const block of toolUseBlocks) {
      const toolUseId = block.id ?? "";
      const toolName = block.name ?? "";
      const toolInput = (block.input ?? {}) as Record<string, unknown>;
      const classification = classifyToolCall(toolName, toolInput);

      send({
        type: "tool_call",
        params: {
          requestId: toolUseId,
          toolUseId,
          name: toolName,
          input: toolInput,
          requiresConfirmation: classification.requiresConfirmation,
          reason: classification.reason || undefined,
        },
      });

      if (classification.requiresConfirmation) {
        await new Promise<void>((resolve) => {
          const checkInterval = setInterval(() => {
            if (isCancelled()) {
              clearInterval(checkInterval);
              resolve();
            }
          }, 100);
        });
      }

      send({ type: "status", params: { status: "executing", requestId: toolUseId } });

      try {
        const result = await Promise.race([
          executeToolByName(toolName, toolInput, cwd),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Tool timeout")), TOOL_TIMEOUT_MS),
          ),
        ]);
        const normalized = normalizeToolResult(result);

        send({
          type: "tool_output",
          params: {
            requestId: toolUseId,
            toolUseId,
            output: normalized.output,
            isError: normalized.isError,
          },
        });

        messages.push({
          role: "user",
          content: [
            { type: "tool_result", tool_use_id: toolUseId, content: normalized.output, is_error: normalized.isError },
            { type: "text", text: "You have fresh tool results." },
          ],
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        send({
          type: "tool_output",
          params: { requestId: toolUseId, toolUseId, output: `Error: ${msg}`, isError: true },
        });

        messages.push({
          role: "user",
          content: [
            { type: "tool_result", tool_use_id: toolUseId, content: `Error: ${msg}`, is_error: true },
            { type: "text", text: "You have fresh tool results." },
          ],
        });
      }
    }
  }
}

export async function startDaemon(): Promise<void> {
  const daemon = new BridgeDaemon();
  await daemon.start();

  process.stdin.on("data", (chunk) => {
    if (chunk.toString().trim() === "ready") {
      console.error("[bridge] Parent process signaled ready");
    }
  });

  process.on("SIGTERM", () => {
    console.error("[bridge] SIGTERM received");
    process.exit(0);
  });

  process.on("SIGINT", () => {
    console.error("[bridge] SIGINT received");
    process.exit(0);
  });
}
