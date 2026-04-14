#!/usr/bin/env node

/**
 * Bridge REPL — test client for the JSON-RPC bridge protocol.
 *
 * Connects to the Unix socket and lets you send messages to the daemon.
 * Useful for testing the protocol without Swift.
 *
 * Usage: npx tsx scripts/bridge-repl.ts
 */

import { connect } from "node:net";
import { readline } from "node:readline";

const SOCKET_PATH = process.env.COMPANION_SOCKET ?? "/Users/rafe/.lobs-companion/run/agent.sock";

interface BridgeMessage {
  jsonrpc: "2.0";
  id?: string | number;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

let requestId = 0;
const pending = new Map<string | number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
let currentRequestId: string | null = null;
let socket: ReturnType<typeof connect>;
let rl: ReturnType<typeof readline.createInterface>;

function nextId(): string {
  return `cli-${++requestId}-${Date.now()}`;
}

function send(msg: Omit<BridgeMessage, "id"> & { id?: string | number }): void {
  const line = JSON.stringify(msg) + "\n";
  socket.write(line);
}

function sendNotification(method: string, params?: Record<string, unknown>): void {
  send({ jsonrpc: "2.0", method, params });
}

function sendRequest(method: string, params?: Record<string, unknown>): Promise<unknown> {
  const id = nextId();
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    send({ jsonrpc: "2.0", id, method, params });
  });
}

function handleMessage(msg: BridgeMessage): void {
  if (msg.error) {
    const pendingEntry = msg.id !== undefined ? pending.get(msg.id) : undefined;
    if (pendingEntry) {
      pending.delete(msg.id);
      pendingEntry.reject(new Error(msg.error.message));
    }
    console.error(`[error] ${msg.error.message}`);
    return;
  }

  if (msg.method) {
    handleNotification(msg.method, msg.params as Record<string, unknown> | undefined);
    return;
  }

  if (msg.id !== undefined) {
    const pendingEntry = pending.get(msg.id);
    if (pendingEntry) {
      pending.delete(msg.id);
      pendingEntry.resolve(msg.result);
    }
    return;
  }
}

function handleNotification(method: string, params?: Record<string, unknown>): void {
  switch (method) {
    case "token":
      process.stdout.write((params?.text as string) ?? "");
      break;
    case "tool_call":
      console.error(`\n[tool_call] ${params?.name} (requiresConfirmation: ${params?.requiresConfirmation})`);
      if (params?.requiresConfirmation) {
        console.error(`  Reason: ${params?.reason}`);
        approveTool(params?.toolUseId as string, true);
      }
      break;
    case "tool_output":
      console.error(`\n[tool_output] ${params?.output}`);
      break;
    case "status":
      if (params?.status === "thinking") {
        process.stderr.write("\r[thinking...]   ");
      } else if (params?.status === "complete") {
        process.stderr.write("\r[done]          \n");
      } else if (params?.status === "cancelled") {
        process.stderr.write("\r[cancelled]     \n");
      } else if (params?.status === "error") {
        process.stderr.write(`\r[error] ${params?.message}\n`);
      } else {
        console.error(`\n[status] ${params?.status}`);
      }
      break;
    case "session_state":
      console.error(`\n[session_state] sessionId=${params?.sessionId} turn=${params?.currentTurn}`);
      break;
    default:
      console.error(`\n[unknown notification] ${method}`, params);
  }
}

async function approveTool(toolUseId: string, approved: boolean): Promise<void> {
  sendNotification("confirm_tool", { requestId: toolUseId, approved });
}

async function main(): Promise<void> {
  console.error(`Connecting to ${SOCKET_PATH}...`);

  socket = connect(SOCKET_PATH, () => {
    console.error("Connected! Type your messages and press Enter.\n");
    rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: "\n> ",
    });

    rl.prompt();

    rl.on("line", async (line) => {
      const message = line.trim();
      if (!message) {
        rl.prompt();
        return;
      }

      if (message === "/quit" || message === "/exit") {
        sendNotification("shutdown");
        setTimeout(() => process.exit(0), 500);
        return;
      }

      if (message === "/list") {
        const result = await sendRequest("list_sessions");
        console.log(JSON.stringify(result, null, 2));
        rl.prompt();
        return;
      }

      if (message.startsWith("/set_project ")) {
        const projectPath = message.slice("/set_project ".length);
        sendNotification("set_project", { projectPath });
        rl.prompt();
        return;
      }

      if (message.startsWith("/cancel ")) {
        const reqId = message.slice("/cancel ".length);
        sendNotification("cancel", { requestId: reqId });
        rl.prompt();
        return;
      }

      const requestId = nextId();
      send({
        jsonrpc: "2.0",
        id: requestId,
        method: "user_message",
        params: { message, requestId },
      });

      currentRequestId = requestId;
      rl.prompt();
    });

    socket.on("data", (chunk) => {
      const lines = chunk.toString().split("\n").filter(Boolean);
      for (const line of lines) {
        try {
          const msg = JSON.parse(line) as BridgeMessage;
          handleMessage(msg);
        } catch {
          console.error("[parse error]", line);
        }
      }
    });

    socket.on("close", () => {
      console.error("\n[disconnected]");
      process.exit(0);
    });

    socket.on("error", (err) => {
      console.error("[socket error]", err);
      process.exit(1);
    });
  });

  socket.on("error", (err) => {
    console.error("Connection failed:", err);
    process.exit(1);
  });
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
