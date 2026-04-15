// Mirror of task-protocol types for the bridge layer. Kept as a separate
// module so we can re-use the frontend `types.ts` shapes without circular deps.
export type {
  Project as ProjectRecord,
  Routine as RoutineRecord,
  Plan,
  PlanStep,
  Artifact,
  Approval,
  Task as TaskRecord,
} from "./types";
