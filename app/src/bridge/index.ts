/**
 * Frontend bridge — wraps Tauri invoke + event.listen against the task daemon.
 *
 * The store listens for runtime events and mutates state; UI calls bridge
 * functions to send commands. When the runtime is absent (web preview), these
 * calls no-op and the store falls back to its in-memory mock simulation.
 */

import type {
  Plan,
  PlanStep,
  ProjectRecord,
  RoutineRecord,
  TaskRecord,
} from "../types-bridge";

let invoke: ((cmd: string, args?: Record<string, unknown>) => Promise<unknown>) | null = null;
let listen:
  | (<T>(event: string, handler: (e: { payload: T }) => void) => Promise<() => void>)
  | null = null;

async function loadTauri(): Promise<boolean> {
  try {
    const core = await import("@tauri-apps/api/core");
    const event = await import("@tauri-apps/api/event");
    invoke = core.invoke as typeof invoke;
    listen = event.listen as unknown as typeof listen;
    return true;
  } catch {
    return false;
  }
}

export interface BridgeHandlers {
  onHydrated?: (p: { projects: ProjectRecord[]; tasks: TaskRecord[]; routines: RoutineRecord[] }) => void;
  onTaskCreated?: (p: { task: TaskRecord }) => void;
  onTaskPlanReady?: (p: { taskId: string; plan: Plan }) => void;
  onTaskStatus?: (p: { taskId: string; status: string }) => void;
  onTaskStepStatus?: (p: { taskId: string; stepId: string; status: string }) => void;
  onTaskActivity?: (p: { taskId: string; event: Record<string, unknown> }) => void;
  onTaskApproval?: (p: { taskId: string; approval: Record<string, unknown> }) => void;
  onTaskArtifact?: (p: { taskId: string; artifact: Record<string, unknown> }) => void;
  onTaskToolCall?: (p: { taskId: string; toolCallId: string; stepId?: string; name: string; input: Record<string, unknown>; status: "running" | "awaiting_approval"; sideEffects?: { filesWritten?: string[]; filesPatched?: string[]; filesEdited?: string[]; filesDeleted?: string[] } }) => void;
  onTaskToolProgress?: (p: { taskId: string; toolCallId: string; chunk: string; stream: "stdout" | "stderr" | "info"; seq: number }) => void;
  onTaskToolResult?: (p: { taskId: string; toolCallId: string; status: "succeeded" | "failed" | "rejected" | "cancelled"; output: string; outputTruncated: boolean; isError: boolean; durationMs: number; sideEffects?: { filesWritten?: string[]; filesPatched?: string[]; filesEdited?: string[]; filesDeleted?: string[] } }) => void;
  onTaskToolError?: (p: { taskId: string; toolCallId: string; code: string; message: string; retryable: boolean }) => void;
  onToolCallPendingApproval?: (p: { taskId: string; toolUseId: string; approvalId?: string; path: string; kind: "write" | "edit" | "delete"; before: string | null; after: string | null }) => void;
  onToolApplied?: (p: { taskId: string; toolUseId: string; path?: string; before?: string | null; after?: string | null }) => void;
  onToolRejected?: (p: { taskId: string; toolUseId: string; reason?: string }) => void;
  onToolReverted?: (p: { taskId: string; toolUseId: string }) => void;
  onTaskFinished?: (p: { taskId: string; status: string }) => void;
  onProjectUpserted?: (p: { project: ProjectRecord }) => void;
  onRoutineUpserted?: (p: { routine: RoutineRecord }) => void;
  onRoutineDeleted?: (p: { id: string }) => void;
  onRuntimeClosed?: () => void;
}

export async function initBridge(handlers: BridgeHandlers): Promise<boolean> {
  const ok = await loadTauri();
  if (!ok || !invoke || !listen) return false;

  const subs: Array<() => void> = [];
  const sub = async <T>(event: string, fn?: (p: T) => void) => {
    if (!fn) return;
    const off = await listen!<T>(event, (e) => fn(e.payload));
    subs.push(off);
  };

  await sub("task:hydrated", handlers.onHydrated);
  await sub("task:task_created", handlers.onTaskCreated);
  await sub("task:task_plan_ready", handlers.onTaskPlanReady);
  await sub("task:task_status", handlers.onTaskStatus);
  await sub("task:task_step_status", handlers.onTaskStepStatus);
  await sub("task:task_activity", handlers.onTaskActivity);
  await sub("task:task_approval", handlers.onTaskApproval);
  await sub("task:task_artifact", handlers.onTaskArtifact);
  await sub("task:task_tool_call", handlers.onTaskToolCall);
  await sub("task:task_tool_progress", handlers.onTaskToolProgress);
  await sub("task:task_tool_result", handlers.onTaskToolResult);
  await sub("task:task_tool_error", handlers.onTaskToolError);
  await sub("task:tool_call_pending_approval", handlers.onToolCallPendingApproval);
  await sub("task:tool_applied", handlers.onToolApplied);
  await sub("task:tool_rejected", handlers.onToolRejected);
  await sub("task:tool_reverted", handlers.onToolReverted);
  await sub("task:task_finished", handlers.onTaskFinished);
  await sub("task:project_upserted", handlers.onProjectUpserted);
  await sub("task:routine_upserted", handlers.onRoutineUpserted);
  await sub("task:routine_deleted", handlers.onRoutineDeleted);
  await sub<null>("task:runtime_closed", () => handlers.onRuntimeClosed?.());

  try {
    await invoke("task_bridge_start");
  } catch (err) {
    console.error("[bridge] start failed:", err);
    subs.forEach((off) => off());
    return false;
  }
  return true;
}

async function send(msg: Record<string, unknown>): Promise<void> {
  if (!invoke) return;
  try {
    await invoke("task_bridge_send", { msg });
  } catch (err) {
    console.error("[bridge] send failed:", err);
  }
}

export const bridge = {
  hydrate: () => send({ type: "hydrate", params: {} }),

  startTask: (taskId: string, projectId: string, prompt: string, routineId?: string) =>
    send({ type: "task_start", params: { taskId, projectId, prompt, routineId } }),

  approvePlan: (taskId: string, editedSteps?: PlanStep[]) =>
    send({ type: "task_approve_plan", params: { taskId, editedSteps } }),

  rejectPlan: (taskId: string) => send({ type: "task_reject_plan", params: { taskId } }),

  resolveApproval: (taskId: string, approvalId: string, approved: boolean) =>
    send({ type: "task_resolve_approval", params: { taskId, approvalId, approved } }),

  steer: (taskId: string, text: string) => send({ type: "task_steer", params: { taskId, text } }),
  cancel: (taskId: string) => send({ type: "task_cancel", params: { taskId } }),
  pause: (taskId: string) => send({ type: "task_pause", params: { taskId } }),
  resume: (taskId: string) => send({ type: "task_resume", params: { taskId } }),
  cancelTool: (taskId: string, toolCallId: string) =>
    send({ type: "task_tool_cancel", params: { taskId, toolCallId } }),

  createProject: (project: Omit<ProjectRecord, "id" | "createdAt" | "lastActiveAt">) =>
    send({ type: "project_create", params: { project } }),
  updateProject: (id: string, updates: Partial<ProjectRecord>) =>
    send({ type: "project_update", params: { id, updates } }),

  createRoutine: (routine: Omit<RoutineRecord, "id" | "createdAt">) =>
    send({ type: "routine_create", params: { routine } }),
  updateRoutine: (id: string, updates: Partial<RoutineRecord>) =>
    send({ type: "routine_update", params: { id, updates } }),
  deleteRoutine: (id: string) => send({ type: "routine_delete", params: { id } }),

  revertFileEdit: (taskId: string, editId: string) =>
    send({ type: "task_revert_edit", params: { taskId, editId } }),
};

export function isBridgeReady(): boolean {
  return invoke !== null;
}
