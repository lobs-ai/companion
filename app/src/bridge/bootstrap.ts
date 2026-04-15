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
} from "../types";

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
    onProjectUpserted: ({ project }) =>
      useAppStore.getState().upsertProject(project as unknown as Project),
    onRoutineUpserted: ({ routine }) =>
      useAppStore.getState().upsertRoutine(routine as unknown as Routine),
    onRoutineDeleted: ({ id }) => useAppStore.getState().removeRoutine(id),
    onRuntimeClosed: () => useAppStore.getState().setBridgeConnected(false),
    onTaskFinished: ({ taskId, status }) =>
      useAppStore.getState().applyTaskStatus(taskId, status as Task["status"]),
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
