import { initBridge } from "./index";
import { useAppStore, loadDemoSeed } from "../store/appStore";
import type {
  Plan,
  PlanStep,
  Task,
  Project,
  Routine,
  Approval,
  Artifact,
  ActivityEvent,
  FileEdit,
  FileEditKind,
} from "../types";

const nowISO = () => new Date().toISOString();

function inferKind(name: string): FileEditKind {
  if (name === "delete" || name === "remove" || name === "rm") return "delete";
  if (name === "write") return "write";
  return "edit";
}

/**
 * Bootstraps the runtime bridge. If the Node task-daemon is reachable, flips
 * bridgeConnected and starts routing events into the store. If not (web/dev
 * without runtime built), leaves the store in mock-simulation mode.
 */
export async function bootstrapBridge(): Promise<void> {
  const store = useAppStore.getState();
  const ok = await initBridge({
    onHydrated: ({ projects, tasks, routines }) => {
      useAppStore.getState().hydrate({
        projects: projects as unknown as Project[],
        tasks: tasks as unknown as Task[],
        routines: routines as unknown as Routine[],
      });
    },
    onTaskCreated: ({ task }) => useAppStore.getState().upsertTask(task as unknown as Task),
    onTaskPlanReady: ({ taskId, plan }) =>
      useAppStore.getState().applyTaskPlanReady(taskId, plan as unknown as Plan),
    onTaskStatus: ({ taskId, status }) =>
      useAppStore.getState().applyTaskStatus(taskId, status as Task["status"]),
    onTaskStepStatus: ({ taskId, stepId, status }) =>
      useAppStore.getState().applyStepStatus(taskId, stepId, status),
    onTaskActivity: ({ taskId, event }) =>
      useAppStore.getState().applyTaskActivity(taskId, event as unknown as ActivityEvent),
    onTaskApproval: ({ taskId, approval }) =>
      useAppStore.getState().applyTaskApproval(taskId, approval as unknown as Approval),
    onTaskArtifact: ({ taskId, artifact }) =>
      useAppStore.getState().applyTaskArtifact(taskId, artifact as unknown as Artifact),
    onTaskToolCall: (p) =>
      useAppStore.getState().applyTaskToolCall(p.taskId, {
        toolCallId: p.toolCallId,
        stepId: p.stepId,
        name: p.name,
        input: p.input,
        status: p.status,
      }),
    onTaskToolProgress: (p) =>
      useAppStore.getState().applyTaskToolProgress(p.taskId, {
        toolCallId: p.toolCallId,
        chunk: p.chunk,
        stream: p.stream,
        seq: p.seq,
      }),
    onTaskToolResult: (p) =>
      useAppStore.getState().applyTaskToolResult(p.taskId, {
        toolCallId: p.toolCallId,
        status: p.status,
        output: p.output,
        outputTruncated: p.outputTruncated,
        isError: p.isError,
        durationMs: p.durationMs,
      }),
    onTaskToolError: (p) =>
      useAppStore.getState().applyTaskToolError(p.taskId, {
        toolCallId: p.toolCallId,
        code: p.code,
        message: p.message,
        retryable: p.retryable,
      }),
    onProjectUpserted: ({ project }) =>
      useAppStore.getState().upsertProject(project as unknown as Project),
    onRoutineUpserted: ({ routine }) =>
      useAppStore.getState().upsertRoutine(routine as unknown as Routine),
    onRoutineDeleted: ({ id }) => useAppStore.getState().removeRoutine(id),
    onRuntimeClosed: () => useAppStore.getState().setBridgeConnected(false),
    onTaskFinished: ({ taskId, status }) =>
      useAppStore.getState().applyTaskStatus(taskId, status as Task["status"]),
    onToolCallPendingApproval: ({ taskId, toolUseId, approvalId, path, kind, before, after }) => {
      const edit: FileEdit = {
        id: toolUseId,
        taskId,
        path,
        kind,
        before,
        after,
        status: "pending",
        approvalId,
        createdAt: nowISO(),
      };
      useAppStore.getState().upsertFileEdit(edit);
    },
    onToolApplied: ({ taskId, toolUseId, path, before, after }) => {
      const store = useAppStore.getState();
      const existing = store.tasks[taskId]?.fileEdits?.[toolUseId];
      if (!existing) {
        if (path !== undefined) {
          store.upsertFileEdit({
            id: toolUseId,
            taskId,
            path,
            kind: before == null ? "write" : after == null ? "delete" : "edit",
            before: before ?? null,
            after: after ?? null,
            status: "applied",
            createdAt: nowISO(),
            resolvedAt: nowISO(),
          });
        }
        return;
      }
      store.setFileEditStatus(taskId, toolUseId, "applied");
    },
    onToolRejected: ({ taskId, toolUseId, reason }) =>
      useAppStore.getState().setFileEditStatus(taskId, toolUseId, "rejected", reason),
    onToolReverted: ({ taskId, toolUseId }) =>
      useAppStore.getState().setFileEditStatus(taskId, toolUseId, "reverted"),
    // Fallback mapping if spec #1 emits task_tool_call / task_tool_result with sideEffects.
    onTaskToolCall: ({ taskId, toolCallId, name, input, sideEffects }) => {
      const files = [
        ...(sideEffects?.filesWritten ?? []),
        ...(sideEffects?.filesPatched ?? []),
      ];
      if (files.length === 0) return;
      const kind = inferKind(name);
      for (const path of files) {
        useAppStore.getState().upsertFileEdit({
          id: files.length === 1 ? toolCallId : `${toolCallId}:${path}`,
          taskId,
          path,
          kind,
          before: typeof input?.old_string === "string" ? (input.old_string as string) : null,
          after: typeof input?.new_string === "string" ? (input.new_string as string) : typeof input?.content === "string" ? (input.content as string) : null,
          status: "pending",
          createdAt: nowISO(),
        });
      }
    },
    onTaskToolResult: ({ taskId, toolCallId, isError, sideEffects }) => {
      const files = [
        ...(sideEffects?.filesWritten ?? []),
        ...(sideEffects?.filesPatched ?? []),
      ];
      if (files.length === 0) return;
      const ids = files.length === 1 ? [toolCallId] : files.map((p) => `${toolCallId}:${p}`);
      for (const id of ids) {
        useAppStore.getState().setFileEditStatus(taskId, id, isError ? "rejected" : "applied");
      }
    },
  });
  store.setBridgeConnected(ok);
  if (!ok) {
    // No runtime available — populate the store with demo data so the UI
    // still has something to show.
    loadDemoSeed();
  }
  // Silence lint about unused param in dev:
  void ({} as PlanStep);
}
