// Domain model for the task-centric Cowork experience.

export type TaskStatus =
  | "planning"
  | "awaiting_approval"
  | "running"
  | "paused"
  | "done"
  | "failed"
  | "cancelled";

export type StepStatus =
  | "pending"
  | "running"
  | "done"
  | "failed"
  | "skipped"
  | "awaiting_approval";

export type ApprovalKind = "plan" | "tool";
export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  status:
    | "pending"
    | "running"
    | "done"
    | "failed"
    | "awaiting_approval"
    | "succeeded"
    | "rejected"
    | "cancelled";
  output?: string;
  outputTruncated?: boolean;
  isError?: boolean;
  durationMs?: number;
  requiresConfirmation?: boolean;
  stepId?: string;
  /** Streaming progress chunks in arrival order. */
  progress?: Array<{ chunk: string; stream: "stdout" | "stderr" | "info"; seq: number }>;
  error?: { code: string; message: string; retryable: boolean };
}

export interface PlanStep {
  id: string;
  title: string;
  detail?: string;
  status: StepStatus;
  toolCallIds: string[];
}

export interface Plan {
  steps: PlanStep[];
  approvedAt?: string;
  editedByUser?: boolean;
}

export interface Approval {
  id: string;
  kind: ApprovalKind;
  status: ApprovalStatus;
  createdAt: string;
  resolvedAt?: string;
  // For kind=tool: the tool call being gated.
  toolCallId?: string;
  summary: string;
  risk: "low" | "medium" | "high";
}

export type ActivityEventKind =
  | "step_started"
  | "step_completed"
  | "tool_call"
  | "file_edit"
  | "note"
  | "steer"
  | "approval_requested"
  | "approval_resolved"
  | "error";

export interface ActivityEvent {
  id: string;
  kind: ActivityEventKind;
  title: string;
  detail?: string;
  timestamp: string;
  stepId?: string;
  toolCallId?: string;
  approvalId?: string;
  artifactId?: string;
}

export type ArtifactKind = "file" | "diff" | "markdown" | "image" | "link";

export interface Document {
  id: string;
  projectId: string;
  title: string;
  content: string; // markdown
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  taskId: string;
  role: "user" | "assistant";
  content: string; // markdown for assistant, plain text for user
  timestamp: string;
}

export interface Artifact {
  id: string;
  kind: ArtifactKind;
  name: string;
  path?: string;
  preview?: string;
  content?: string;
  createdAt: string;
}

export interface SteerMessage {
  id: string;
  text: string;
  timestamp: string;
  incorporated?: boolean;
}

export type FileEditStatus = "pending" | "applied" | "rejected" | "reverted";
export type FileEditKind = "write" | "edit" | "delete";

export interface FileEdit {
  id: string; // stable; equals toolUseId from runtime
  taskId: string;
  path: string;
  kind: FileEditKind;
  before: string | null;
  after: string | null;
  status: FileEditStatus;
  approvalId?: string;
  createdAt: string;
  resolvedAt?: string;
  error?: string;
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  prompt: string;
  status: TaskStatus;
  plan?: Plan;
  activity: ActivityEvent[];
  approvals: Approval[];
  artifacts: Artifact[];
  toolCalls: Record<string, ToolCall>;
  steer: SteerMessage[];
  chat?: ChatMessage[];
  fileEdits?: Record<string, FileEdit>;
  fileEditOrder?: string[];
  createdAt: string;
  updatedAt: string;
  // Optional origin (if created by a routine run).
  routineId?: string;
}

export interface Project {
  id: string;
  name: string;
  rootPath: string;
  description?: string;
  instructions: string; // markdown, proxies AGENTS.md
  filesWatched: string[];
  documents?: Document[];
  color?: string;
  createdAt: string;
  lastActiveAt: string;
}

export interface Routine {
  id: string;
  projectId: string;
  title: string;
  promptTemplate: string;
  cron: string;
  autoApprovePlan: boolean;
  enabled: boolean;
  lastRunAt?: string;
  nextRunAt?: string;
  createdAt: string;
}

// Navigation — replaces the old panel system.
export type ViewName = "home" | "project" | "task";

export interface UIState {
  view: ViewName;
  activeProjectId?: string;
  activeTaskId?: string;
  projectTab: "tasks" | "files" | "documents" | "instructions" | "routines" | "memory";
  activeArtifactId?: string;
  activeDocumentId?: string;
  activeFileEditId?: string;
  artifactsTab?: "artifacts" | "changes";
  showCommandPalette: boolean;
  showSettings: boolean;
  showAbout: boolean;
  showRoutineEditor: boolean;
  routineEditorId?: string; // undefined = new routine
  showNewTaskModal: boolean;
  showNewProjectModal: boolean;
  leftRailCollapsed: boolean;
  artifactsSidebarCollapsed: boolean;
}
