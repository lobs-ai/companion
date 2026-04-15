/**
 * Bridge protocol — JSON-RPC 2.0 over Unix domain socket.
 *
 * Protocol messages:
 * - Swift → Node: user_message, tool_result, confirm_tool, cancel, set_project, shutdown
 * - Node → Swift: token, tool_call (requires_confirmation), tool_output, status, error, session_state
 */

import { EventEmitter } from "node:events";
import type { ContentBlock, ToolUseBlock } from "@agentic/llm";
import type { SessionContext } from "./session.js";

export interface ToolCallClassification {
  requiresConfirmation: boolean;
  reason: string;
}

const WRITE_TOOLS = new Set(["write", "edit", "delete", "remove", "rm"]);
const SHELL_TOOLS = new Set(["exec", "bash", "shell"]);
const DANGEROUS_TOOLS = new Set(["delete", "remove", "rm", "shutdown", "reboot"]);

export function classifyToolCall(toolName: string, toolInput: Record<string, unknown>): ToolCallClassification {
  if (DANGEROUS_TOOLS.has(toolName)) {
    return { requiresConfirmation: true, reason: "Dangerous operation" };
  }

  if (WRITE_TOOLS.has(toolName)) {
    const hasPath = toolInput.file_path || toolInput.path || toolInput.output_path;
    if (hasPath) {
      return { requiresConfirmation: true, reason: "File write operation" };
    }
  }

  if (SHELL_TOOLS.has(toolName)) {
    return { requiresConfirmation: true, reason: "Shell command execution" };
  }

  return { requiresConfirmation: false, reason: "" };
}

export interface BridgeMessage {
  jsonrpc: "2.0";
  id?: string | number;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export type SwiftToNodeMessage =
  | { type: "user_message"; params: { message: string; requestId: string } }
  | { type: "tool_result"; params: { requestId: string; toolUseId: string; output: string; isError?: boolean } }
  | { type: "confirm_tool"; params: { requestId: string; approved: boolean } }
  | { type: "cancel"; params: { requestId: string } }
  | { type: "set_project"; params: { projectPath: string } }
  | { type: "shutdown" };

export type NodeToSwiftMessage =
  | { type: "token"; params: { requestId: string; text: string } }
  | { type: "tool_call"; params: { requestId: string; toolUseId: string; name: string; input: Record<string, unknown>; requiresConfirmation: boolean; reason?: string } }
  | { type: "tool_output"; params: { requestId: string; toolUseId: string; output: string; isError?: boolean } }
  | { type: "status"; params: { status: "thinking" | "executing" | "cancelled" | "complete" | "error"; requestId?: string; message?: string } }
  | { type: "error"; params: { code: number; message: string } }
  | { type: "session_state"; params: { sessionId: string; currentTurn: number; lastActivity: string } }
  | { type: "tool_call_pending_approval"; params: { requestId?: string; toolUseId: string; path: string; kind: "write" | "edit" | "delete"; before: string | null; after: string | null; approvalId?: string } }
  | { type: "tool_applied"; params: { toolUseId: string; path?: string; before?: string | null; after?: string | null } }
  | { type: "tool_rejected"; params: { toolUseId: string; reason?: string } }
  | { type: "tool_reverted"; params: { toolUseId: string } };

export type SwiftToNodeFileEditMessage =
  | { type: "task_revert_edit"; params: { taskId: string; editId: string } };

export class BridgeProtocol extends EventEmitter {
  private requestId = 0;
  private pendingRequests = new Map<string, { resolve: (value: unknown) => void; reject: (err: Error) => void }>();

  newRequestId(): string {
    return `req-${++this.requestId}-${Date.now()}`;
  }

  send(msg: NodeToSwiftMessage): void {
    this.emit("send", msg);
  }

  parseIncoming(line: string): void {
    let msg: BridgeMessage;
    try {
      msg = JSON.parse(line) as BridgeMessage;
    } catch {
      this.emit("error", { code: -32700, message: "Parse error" });
      return;
    }

    if (msg.error) {
      if (msg.id !== undefined) {
        const pending = this.pendingRequests.get(String(msg.id));
        if (pending) {
          this.pendingRequests.delete(String(msg.id));
          pending.reject(new Error(msg.error.message));
        }
      }
      return;
    }

    if (msg.method) {
      this.emit("message", msg.params as unknown as SwiftToNodeMessage);
      return;
    }

    if (msg.id !== undefined && msg.result !== undefined) {
      const pending = this.pendingRequests.get(String(msg.id));
      if (pending) {
        this.pendingRequests.delete(String(msg.id));
        pending.resolve(msg.result);
      }
    }
  }

  buildMessage(msg: NodeToSwiftMessage): string {
    const bridgeMsg: BridgeMessage = {
      jsonrpc: "2.0",
      id: this.newRequestId(),
      ...msg,
    };
    return JSON.stringify(bridgeMsg) + "\n";
  }

  buildNotification(msg: Omit<NodeToSwiftMessage, never>): string {
    const bridgeMsg: BridgeMessage = {
      jsonrpc: "2.0",
      ...msg,
    };
    return JSON.stringify(bridgeMsg) + "\n";
  }
}
