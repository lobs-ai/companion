export type MessageRole = "user" | "assistant";

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  requiresConfirmation: boolean;
  status: "pending" | "confirmed" | "denied" | "executing" | "completed" | "failed";
  output?: string;
}

export interface Message {
  id: string;
  role: MessageRole;
  content: string;
  timestamp: Date;
  toolCalls?: ToolCall[];
}

export interface Session {
  id: string;
  title: string;
  projectPath: string;
  projectName: string;
  createdAt: Date;
  lastActivity: Date;
  messages: Message[];
  currentTurn: number;
}

export interface Project {
  id: string;
  path: string;
  name: string;
  lastAccessed: Date;
}

export type Panel = "context" | "conversation" | "toolOutput";

export interface ToolOutput {
  id: string;
  toolName: string;
  output: string;
  isError: boolean;
  timestamp: Date;
}