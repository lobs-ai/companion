/**
 * Session management for Lobs Companion.
 *
 * Manages session directories under ~/.lobs-companion/sessions/
 * with auto-naming, transcript persistence, and resumption.
 */

import {
  mkdirSync,
  appendFileSync,
  writeFileSync,
  readFileSync,
  existsSync,
  readdirSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { homedir } from "node:os";
import type { LLMMessage } from "@agentic/llm";

const COMPANION_HOME = resolve(homedir(), ".lobs-companion");
const SESSIONS_DIR = join(COMPANION_HOME, "sessions");

function slugifyPath(p: string): string {
  return p
    .replace(/[^a-zA-Z0-9]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

function shortHash(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(16).padStart(6, "0").slice(0, 6);
}

export interface SessionContext {
  sessionId: string;
  sessionDir: string;
  projectPath: string;
  projectSlug: string;
  model: string;
  agentType: string;
  startTime: string;
  systemPrompt: string;
}

export interface TurnRecord {
  turn: number;
  timestamp: string;
  userMessage: string;
  assistantMessage: string;
  toolCalls: Array<{ name: string; input: Record<string, unknown> }>;
  toolResults: Array<{ name: string; output: string; error?: boolean }>;
}

export interface SessionState {
  sessionId: string;
  currentTurn: number;
  lastActivity: string;
  messages: LLMMessage[];
}

function generateSessionId(projectPath: string): string {
  const slug = slugifyPath(projectPath);
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const unique = shortHash(`${slug}-${date}-${Date.now()}`);
  return `${slug}-${date}-${unique}`;
}

export function createSession(
  projectPath: string,
  model: string,
  systemPrompt: string,
  agentType = "assistant",
): SessionContext {
  const sessionId = generateSessionId(projectPath);
  const sessionDir = join(SESSIONS_DIR, sessionId);
  mkdirSync(sessionDir, { recursive: true });

  const context: SessionContext = {
    sessionId,
    sessionDir,
    projectPath,
    projectSlug: slugifyPath(projectPath),
    model,
    agentType,
    startTime: new Date().toISOString(),
    systemPrompt,
  };

  writeFileSync(
    join(sessionDir, "context.json"),
    JSON.stringify(context, null, 2),
  );

  writeFileSync(
    join(sessionDir, "state.json"),
    JSON.stringify(
      {
        sessionId,
        currentTurn: 0,
        lastActivity: context.startTime,
        messages: [],
      } satisfies SessionState,
      null,
      2,
    ),
  );

  return context;
}

export function appendTurn(
  sessionDir: string,
  turn: number,
  userMessage: string,
  assistantMessage: string,
  toolCalls: Array<{ name: string; input: Record<string, unknown> }>,
  toolResults: Array<{ name: string; output: string; error?: boolean }>,
): void {
  const record: TurnRecord & { type: "turn" } = {
    type: "turn",
    turn,
    timestamp: new Date().toISOString(),
    userMessage,
    assistantMessage,
    toolCalls,
    toolResults,
  };

  appendFileSync(
    join(sessionDir, "transcript.jsonl"),
    JSON.stringify(record) + "\n",
  );
}

export function updateSessionState(
  sessionDir: string,
  state: SessionState,
): void {
  writeFileSync(join(sessionDir, "state.json"), JSON.stringify(state, null, 2));
}

export function loadSession(sessionId: string): SessionContext | null {
  const sessionDir = join(SESSIONS_DIR, sessionId);
  const contextPath = join(sessionDir, "context.json");

  if (!existsSync(contextPath)) return null;

  try {
    return JSON.parse(readFileSync(contextPath, "utf-8")) as SessionContext;
  } catch {
    return null;
  }
}

export function loadTranscript(
  sessionDir: string,
): Array<TurnRecord & { type: "turn" }> {
  const transcriptPath = join(sessionDir, "transcript.jsonl");
  if (!existsSync(transcriptPath)) return [];

  const content = readFileSync(transcriptPath, "utf-8");
  const lines = content.split("\n").filter(Boolean);
  const records: Array<TurnRecord & { type: "turn" }> = [];

  for (const line of lines) {
    try {
      const record = JSON.parse(line);
      if (record.type === "turn") {
        records.push(record);
      }
    } catch {
      // skip malformed lines
    }
  }

  return records;
}

export function buildResumableMessages(
  transcript: Array<TurnRecord & { type: "turn" }>,
): { messages: LLMMessage[]; lastTurn: number } {
  const messages: LLMMessage[] = [];

  for (const record of transcript) {
    if (record.userMessage) {
      messages.push({ role: "user", content: record.userMessage });
    }
    if (record.assistantMessage) {
      messages.push({ role: "assistant", content: record.assistantMessage });
    }
  }

  return { messages, lastTurn: transcript.length };
}

export function listSessions(): Array<{
  sessionId: string;
  sessionDir: string;
  context: SessionContext;
}> {
  if (!existsSync(SESSIONS_DIR)) return [];

  let entries: string[] = [];
  try {
    entries = readdirSync(SESSIONS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  } catch {
    return [];
  }

  const sessions: Array<{
    sessionId: string;
    sessionDir: string;
    context: SessionContext;
  }> = [];

  for (const sessionId of entries) {
    const sessionDir = join(SESSIONS_DIR, sessionId);
    const context = loadSession(sessionId);
    if (context) {
      sessions.push({ sessionId, sessionDir, context });
    }
  }

  sessions.sort(
    (a, b) =>
      new Date(b.context.startTime).getTime() -
      new Date(a.context.startTime).getTime(),
  );

  return sessions;
}
