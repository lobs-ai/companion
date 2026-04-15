/**
 * Task-centric bridge protocol additions.
 *
 * Extends the session/message protocol in bridge-protocol.ts with task lifecycle
 * messages that model the Cowork experience: describe a deliverable, agent plans,
 * user approves, agent executes with live step updates and human-in-loop gates.
 */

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
}

export interface TaskArtifact {
  id: string;
  kind: "file" | "diff" | "markdown" | "image" | "link";
  name: string;
  path?: string;
  preview?: string;
  content?: string;
  createdAt: string;
}

export interface Approval {
  id: string;
  kind: "plan" | "tool";
  status: "pending" | "approved" | "rejected";
  summary: string;
  risk: "low" | "medium" | "high";
  toolCallId?: string;
  createdAt: string;
  resolvedAt?: string;
}

export type TaskToolCallStatus =
  | "running"
  | "awaiting_approval"
  | "succeeded"
  | "failed"
  | "rejected"
  | "cancelled";

export interface TaskToolCall {
  id: string;
  stepId?: string;
  name: string;
  input: Record<string, unknown>;
  status: TaskToolCallStatus;
  output?: string;
  outputTruncated?: boolean;
  isError?: boolean;
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
}

export interface TaskRecord {
  id: string;
  projectId: string;
  title: string;
  prompt: string;
  status: TaskStatus;
  plan?: Plan;
  artifacts: TaskArtifact[];
  approvals: Approval[];
  toolCalls?: TaskToolCall[];
  createdAt: string;
  updatedAt: string;
  routineId?: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  rootPath: string;
  description?: string;
  instructions: string;
  filesWatched: string[];
  color?: string;
  createdAt: string;
  lastActiveAt: string;
}

export interface RoutineRecord {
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

// Frontend → runtime
export type FrontendToRuntimeMessage =
  | { type: "task_start"; params: { taskId: string; projectId: string; prompt: string; routineId?: string } }
  | { type: "task_approve_plan"; params: { taskId: string; editedSteps?: PlanStep[] } }
  | { type: "task_reject_plan"; params: { taskId: string } }
  | { type: "task_resolve_approval"; params: { taskId: string; approvalId: string; approved: boolean } }
  | { type: "task_steer"; params: { taskId: string; text: string } }
  | { type: "task_cancel"; params: { taskId: string } }
  | { type: "task_pause"; params: { taskId: string } }
  | { type: "task_resume"; params: { taskId: string } }
  | { type: "task_tool_cancel"; params: { taskId: string; toolCallId: string } }
  | { type: "project_create"; params: { project: Omit<ProjectRecord, "id" | "createdAt" | "lastActiveAt"> } }
  | { type: "project_update"; params: { id: string; updates: Partial<ProjectRecord> } }
  | { type: "routine_create"; params: { routine: Omit<RoutineRecord, "id" | "createdAt"> } }
  | { type: "routine_update"; params: { id: string; updates: Partial<RoutineRecord> } }
  | { type: "routine_delete"; params: { id: string } }
  | { type: "hydrate"; params: Record<string, never> };

// Runtime → frontend
export type RuntimeToFrontendMessage =
  | { type: "hydrated"; params: { projects: ProjectRecord[]; tasks: TaskRecord[]; routines: RoutineRecord[] } }
  | { type: "task_created"; params: { task: TaskRecord } }
  | { type: "task_plan_ready"; params: { taskId: string; plan: Plan } }
  | { type: "task_status"; params: { taskId: string; status: TaskStatus } }
  | { type: "task_step_status"; params: { taskId: string; stepId: string; status: StepStatus } }
  | {
      type: "task_activity";
      params: {
        taskId: string;
        event: {
          id: string;
          kind:
            | "step_started"
            | "step_completed"
            | "tool_call"
            | "file_edit"
            | "note"
            | "steer"
            | "approval_requested"
            | "approval_resolved"
            | "error";
          title: string;
          detail?: string;
          timestamp: string;
          stepId?: string;
          toolCallId?: string;
          approvalId?: string;
          artifactId?: string;
        };
      };
    }
  | { type: "task_approval"; params: { taskId: string; approval: Approval } }
  | { type: "task_artifact"; params: { taskId: string; artifact: TaskArtifact } }
  | {
      type: "task_tool_call";
      params: {
        taskId: string;
        toolCallId: string;
        stepId?: string;
        name: string;
        input: Record<string, unknown>;
        status: "running" | "awaiting_approval";
      };
    }
  | {
      type: "task_tool_progress";
      params: {
        taskId: string;
        toolCallId: string;
        chunk: string;
        stream: "stdout" | "stderr" | "info";
        seq: number;
      };
    }
  | {
      type: "task_tool_result";
      params: {
        taskId: string;
        toolCallId: string;
        status: "succeeded" | "failed" | "rejected" | "cancelled";
        output: string;
        outputTruncated: boolean;
        isError: boolean;
        durationMs: number;
      };
    }
  | {
      type: "task_tool_error";
      params: {
        taskId: string;
        toolCallId: string;
        code: string;
        message: string;
        retryable: boolean;
      };
    }
  | { type: "task_finished"; params: { taskId: string; status: TaskStatus } }
  | { type: "project_upserted"; params: { project: ProjectRecord } }
  | { type: "routine_upserted"; params: { routine: RoutineRecord } }
  | { type: "routine_deleted"; params: { id: string } }
  | { type: "runtime_error"; params: { code: number; message: string } };

export type AnyTaskMessage = FrontendToRuntimeMessage | RuntimeToFrontendMessage;
