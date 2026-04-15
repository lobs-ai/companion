import { create } from "zustand";
import type {
  Project,
  Task,
  Routine,
  UIState,
  SteerMessage,
  ActivityEvent,
  Artifact,
  ToolCall,
  PlanStep,
  Approval,
  Document,
  ChatMessage,
  FileEdit,
  FileEditStatus,
} from "../types";
import { seedProjects, seedTasks, seedRoutines } from "./seed";
import { bridge } from "../bridge";

export function loadDemoSeed() {
  useAppStore.setState({
    projects: seedProjects(),
    tasks: seedTasks(),
    routines: seedRoutines(),
  });
}

interface AppState {
  // Bridge
  bridgeConnected: boolean;
  setBridgeConnected: (v: boolean) => void;

  // Domain
  projects: Record<string, Project>;
  tasks: Record<string, Task>;
  routines: Record<string, Routine>;
  hydrate: (data: { projects: Project[]; tasks: Task[]; routines: Routine[] }) => void;
  upsertProject: (project: Project) => void;
  upsertTask: (task: Task) => void;
  upsertRoutine: (routine: Routine) => void;
  removeRoutine: (id: string) => void;
  applyTaskPlanReady: (taskId: string, plan: Task["plan"]) => void;
  applyTaskStatus: (taskId: string, status: Task["status"]) => void;
  applyStepStatus: (taskId: string, stepId: string, status: string) => void;
  applyTaskActivity: (taskId: string, event: ActivityEvent) => void;
  applyTaskApproval: (taskId: string, approval: Approval) => void;
  applyTaskArtifact: (taskId: string, artifact: Artifact) => void;
  applyTaskToolCall: (
    taskId: string,
    params: {
      toolCallId: string;
      stepId?: string;
      name: string;
      input: Record<string, unknown>;
      status: "running" | "awaiting_approval";
    },
  ) => void;
  applyTaskToolProgress: (
    taskId: string,
    params: { toolCallId: string; chunk: string; stream: "stdout" | "stderr" | "info"; seq: number },
  ) => void;
  applyTaskToolResult: (
    taskId: string,
    params: {
      toolCallId: string;
      status: "succeeded" | "failed" | "rejected" | "cancelled";
      output: string;
      outputTruncated: boolean;
      isError: boolean;
      durationMs: number;
    },
  ) => void;
  applyTaskToolError: (
    taskId: string,
    params: { toolCallId: string; code: string; message: string; retryable: boolean },
  ) => void;

  // Connection / model config (kept from old store)
  isConnected: boolean;
  selectedProvider: string;
  selectedModel: string;
  temperature: number;

  // UI
  ui: UIState;

  // Navigation
  openHome: () => void;
  openProject: (projectId: string, tab?: UIState["projectTab"]) => void;
  openTask: (taskId: string) => void;
  setProjectTab: (tab: UIState["projectTab"]) => void;

  // Modals / panels
  setActiveArtifact: (id: string | undefined) => void;
  setActiveDocument: (id: string | undefined) => void;
  updateArtifact: (taskId: string, artifactId: string, updates: Partial<Artifact>) => void;
  createDocument: (projectId: string, title?: string) => Document;
  updateDocument: (projectId: string, documentId: string, updates: Partial<Document>) => void;
  deleteDocument: (projectId: string, documentId: string) => void;
  addChatMessage: (taskId: string, role: "user" | "assistant", content: string) => ChatMessage;
  setShowCommandPalette: (show: boolean) => void;
  setShowSettings: (show: boolean) => void;
  setShowAbout: (show: boolean) => void;
  setShowRoutineEditor: (show: boolean, routineId?: string) => void;
  setShowNewTaskModal: (show: boolean) => void;
  setShowNewProjectModal: (show: boolean) => void;
  toggleLeftRail: () => void;
  toggleArtifactsSidebar: () => void;

  // Projects
  createProject: (p: Omit<Project, "id" | "createdAt" | "lastActiveAt">) => Project;
  updateProject: (id: string, updates: Partial<Project>) => void;

  // Tasks
  createTask: (prompt: string, projectId: string) => Task;
  approvePlan: (taskId: string) => void;
  rejectPlan: (taskId: string) => void;
  editPlanStep: (taskId: string, stepId: string, updates: Partial<PlanStep>) => void;
  cancelTask: (taskId: string) => void;
  pauseTask: (taskId: string) => void;
  resumeTask: (taskId: string) => void;
  advanceStep: (taskId: string) => void;
  addActivity: (taskId: string, event: ActivityEvent) => void;
  addArtifact: (taskId: string, artifact: Artifact) => void;
  resolveApproval: (taskId: string, approvalId: string, approved: boolean) => void;
  addSteer: (taskId: string, text: string) => void;
  requestToolApproval: (taskId: string, toolCall: ToolCall, summary: string, risk: Approval["risk"]) => void;

  // File edits
  upsertFileEdit: (edit: FileEdit) => void;
  setFileEditStatus: (taskId: string, editId: string, status: FileEditStatus, error?: string) => void;
  approveFileEdit: (taskId: string, editId: string) => void;
  rejectFileEdit: (taskId: string, editId: string) => void;
  approveAllFileEdits: (taskId: string) => void;
  revertFileEdit: (taskId: string, editId: string) => void;
  setActiveFileEdit: (id: string | undefined) => void;
  setArtifactsTab: (tab: "artifacts" | "changes") => void;

  // Routines
  createRoutine: (r: Omit<Routine, "id" | "createdAt">) => Routine;
  updateRoutine: (id: string, updates: Partial<Routine>) => void;
  deleteRoutine: (id: string) => void;

  // Settings
  setProvider: (provider: string) => void;
  setModel: (model: string) => void;
  setTemperature: (temp: number) => void;
  setIsConnected: (connected: boolean) => void;

  // Internal simulation helpers (dev-only mock flows).
  _simulatePlan: (taskId: string) => void;
  _simulateRun: (taskId: string) => void;
}

const nowISO = () => new Date().toISOString();

// Tasks from the runtime carry the persisted subset. Fill in frontend-only
// fields (activity, toolCalls, steer) if missing so the UI can render.
function normalizeTask(t: Partial<Task> & { id: string; projectId: string }): Task {
  return {
    title: "",
    prompt: "",
    status: "planning",
    activity: [],
    approvals: [],
    artifacts: [],
    toolCalls: {},
    steer: [],
    createdAt: nowISO(),
    updatedAt: nowISO(),
    ...t,
  } as Task;
}

const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

export const useAppStore = create<AppState>((set, get) => ({
  bridgeConnected: false,
  setBridgeConnected: (v) => set({ bridgeConnected: v }),

  projects: {},
  tasks: {},
  routines: {},

  hydrate: (data) =>
    set(() => ({
      projects: Object.fromEntries(data.projects.map((p) => [p.id, p])),
      tasks: Object.fromEntries(data.tasks.map((t) => [t.id, normalizeTask(t)])),
      routines: Object.fromEntries(data.routines.map((r) => [r.id, r])),
    })),
  upsertProject: (project) =>
    set((s) => ({ projects: { ...s.projects, [project.id]: project } })),
  upsertTask: (task) =>
    set((s) => ({ tasks: { ...s.tasks, [task.id]: normalizeTask({ ...s.tasks[task.id], ...task }) } })),
  upsertRoutine: (routine) =>
    set((s) => ({ routines: { ...s.routines, [routine.id]: routine } })),
  removeRoutine: (id) =>
    set((s) => {
      const { [id]: _, ...rest } = s.routines;
      return { routines: rest };
    }),
  applyTaskPlanReady: (taskId, plan) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t || !plan) return s;
      return { tasks: { ...s.tasks, [taskId]: { ...t, plan, status: "awaiting_approval", updatedAt: nowISO() } } };
    }),
  applyTaskStatus: (taskId, status) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      return { tasks: { ...s.tasks, [taskId]: { ...t, status, updatedAt: nowISO() } } };
    }),
  applyStepStatus: (taskId, stepId, status) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t?.plan) return s;
      const steps = t.plan.steps.map((st) =>
        st.id === stepId ? { ...st, status: status as PlanStep["status"] } : st,
      );
      return { tasks: { ...s.tasks, [taskId]: { ...t, plan: { ...t.plan, steps }, updatedAt: nowISO() } } };
    }),
  applyTaskActivity: (taskId, event) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      return { tasks: { ...s.tasks, [taskId]: { ...t, activity: [...t.activity, event], updatedAt: nowISO() } } };
    }),
  applyTaskApproval: (taskId, approval) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      const existing = t.approvals.findIndex((a) => a.id === approval.id);
      const approvals = existing === -1 ? [...t.approvals, approval] : t.approvals.map((a, i) => (i === existing ? approval : a));
      return { tasks: { ...s.tasks, [taskId]: { ...t, approvals, updatedAt: nowISO() } } };
    }),
  applyTaskArtifact: (taskId, artifact) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      return { tasks: { ...s.tasks, [taskId]: { ...t, artifacts: [...t.artifacts, artifact], updatedAt: nowISO() } } };
    }),
  applyTaskToolCall: (taskId, { toolCallId, stepId, name, input, status }) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      const existing = t.toolCalls[toolCallId];
      const tool: ToolCall = {
        ...(existing ?? { id: toolCallId, input, name, status: "running" as const }),
        id: toolCallId,
        stepId,
        name,
        input,
        status,
      };
      return {
        tasks: {
          ...s.tasks,
          [taskId]: {
            ...t,
            toolCalls: { ...t.toolCalls, [toolCallId]: tool },
            updatedAt: nowISO(),
          },
        },
      };
    }),
  applyTaskToolProgress: (taskId, { toolCallId, chunk, stream, seq }) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      const existing = t.toolCalls[toolCallId];
      if (!existing) return s;
      const progress = [...(existing.progress ?? []), { chunk, stream, seq }];
      return {
        tasks: {
          ...s.tasks,
          [taskId]: {
            ...t,
            toolCalls: { ...t.toolCalls, [toolCallId]: { ...existing, progress } },
            updatedAt: nowISO(),
          },
        },
      };
    }),
  applyTaskToolResult: (taskId, { toolCallId, status, output, outputTruncated, isError, durationMs }) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      const existing = t.toolCalls[toolCallId];
      if (!existing) return s;
      const next: ToolCall = {
        ...existing,
        status,
        output,
        outputTruncated,
        isError,
        durationMs,
      };
      return {
        tasks: {
          ...s.tasks,
          [taskId]: {
            ...t,
            toolCalls: { ...t.toolCalls, [toolCallId]: next },
            updatedAt: nowISO(),
          },
        },
      };
    }),
  applyTaskToolError: (taskId, { toolCallId, code, message, retryable }) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      const existing = t.toolCalls[toolCallId];
      if (!existing) return s;
      const next: ToolCall = { ...existing, error: { code, message, retryable } };
      return {
        tasks: {
          ...s.tasks,
          [taskId]: {
            ...t,
            toolCalls: { ...t.toolCalls, [toolCallId]: next },
            updatedAt: nowISO(),
          },
        },
      };
    }),

  isConnected: true,
  selectedProvider: "anthropic",
  selectedModel: "claude-sonnet-4-20250514",
  temperature: 0.7,

  ui: {
    view: "home",
    projectTab: "tasks",
    showCommandPalette: false,
    showSettings: false,
    showAbout: false,
    showRoutineEditor: false,
    showNewTaskModal: false,
    showNewProjectModal: false,
    leftRailCollapsed: false,
    artifactsSidebarCollapsed: false,
    artifactsTab: "artifacts",
  },

  openHome: () =>
    set((s) => ({ ui: { ...s.ui, view: "home", activeTaskId: undefined, activeProjectId: undefined } })),
  openProject: (projectId, tab) =>
    set((s) => ({
      ui: {
        ...s.ui,
        view: "project",
        activeProjectId: projectId,
        projectTab: tab ?? s.ui.projectTab,
      },
    })),
  openTask: (taskId) =>
    set((s) => {
      const task = s.tasks[taskId];
      return {
        ui: {
          ...s.ui,
          view: "task",
          activeTaskId: taskId,
          activeProjectId: task?.projectId ?? s.ui.activeProjectId,
        },
      };
    }),
  setProjectTab: (tab) => set((s) => ({ ui: { ...s.ui, projectTab: tab } })),

  setActiveArtifact: (id) => set((s) => ({ ui: { ...s.ui, activeArtifactId: id } })),
  setActiveDocument: (id) => set((s) => ({ ui: { ...s.ui, activeDocumentId: id } })),

  updateArtifact: (taskId, artifactId, updates) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      const artifacts = t.artifacts.map((a) =>
        a.id === artifactId ? { ...a, ...updates } : a,
      );
      return { tasks: { ...s.tasks, [taskId]: { ...t, artifacts, updatedAt: nowISO() } } };
    }),

  createDocument: (projectId, title) => {
    const doc: Document = {
      id: uid(),
      projectId,
      title: title ?? "Untitled document",
      content: `# ${title ?? "Untitled document"}\n\nStart writing...\n`,
      createdAt: nowISO(),
      updatedAt: nowISO(),
    };
    set((s) => {
      const p = s.projects[projectId];
      if (!p) return s;
      const documents = [...(p.documents ?? []), doc];
      return { projects: { ...s.projects, [projectId]: { ...p, documents } } };
    });
    return doc;
  },

  updateDocument: (projectId, documentId, updates) =>
    set((s) => {
      const p = s.projects[projectId];
      if (!p) return s;
      const documents = (p.documents ?? []).map((d) =>
        d.id === documentId ? { ...d, ...updates, updatedAt: nowISO() } : d,
      );
      return { projects: { ...s.projects, [projectId]: { ...p, documents } } };
    }),

  deleteDocument: (projectId, documentId) =>
    set((s) => {
      const p = s.projects[projectId];
      if (!p) return s;
      const documents = (p.documents ?? []).filter((d) => d.id !== documentId);
      return { projects: { ...s.projects, [projectId]: { ...p, documents } } };
    }),

  addChatMessage: (taskId, role, content) => {
    const msg: ChatMessage = {
      id: uid(),
      taskId,
      role,
      content,
      timestamp: nowISO(),
    };
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      const chat = [...(t.chat ?? []), msg];
      return { tasks: { ...s.tasks, [taskId]: { ...t, chat, updatedAt: nowISO() } } };
    });
    return msg;
  },

  setShowCommandPalette: (show) => set((s) => ({ ui: { ...s.ui, showCommandPalette: show } })),
  setShowSettings: (show) => set((s) => ({ ui: { ...s.ui, showSettings: show } })),
  setShowAbout: (show) => set((s) => ({ ui: { ...s.ui, showAbout: show } })),
  setShowRoutineEditor: (show, routineId) =>
    set((s) => ({ ui: { ...s.ui, showRoutineEditor: show, routineEditorId: routineId } })),
  setShowNewTaskModal: (show) => set((s) => ({ ui: { ...s.ui, showNewTaskModal: show } })),
  setShowNewProjectModal: (show) => set((s) => ({ ui: { ...s.ui, showNewProjectModal: show } })),
  toggleLeftRail: () => set((s) => ({ ui: { ...s.ui, leftRailCollapsed: !s.ui.leftRailCollapsed } })),
  toggleArtifactsSidebar: () =>
    set((s) => ({ ui: { ...s.ui, artifactsSidebarCollapsed: !s.ui.artifactsSidebarCollapsed } })),

  createProject: (p) => {
    const project: Project = {
      ...p,
      id: uid(),
      createdAt: nowISO(),
      lastActiveAt: nowISO(),
    };
    set((s) => ({ projects: { ...s.projects, [project.id]: project } }));
    if (get().bridgeConnected) {
      void bridge.createProject({
        name: project.name,
        rootPath: project.rootPath,
        description: project.description,
        instructions: project.instructions,
        filesWatched: project.filesWatched,
        color: project.color,
      } as unknown as Parameters<typeof bridge.createProject>[0]);
    }
    return project;
  },
  updateProject: (id, updates) =>
    set((s) => {
      const p = s.projects[id];
      if (!p) return s;
      return { projects: { ...s.projects, [id]: { ...p, ...updates } } };
    }),

  createTask: (prompt, projectId) => {
    const task: Task = {
      id: uid(),
      projectId,
      title: prompt.slice(0, 60) || "Untitled task",
      prompt,
      status: "planning",
      activity: [
        {
          id: uid(),
          kind: "note",
          title: "Task created",
          detail: prompt,
          timestamp: nowISO(),
        },
      ],
      approvals: [],
      artifacts: [],
      toolCalls: {},
      steer: [],
      createdAt: nowISO(),
      updatedAt: nowISO(),
    };
    set((s) => ({ tasks: { ...s.tasks, [task.id]: task } }));
    if (get().bridgeConnected) {
      void bridge.startTask(task.id, projectId, prompt);
    } else {
      setTimeout(() => get()._simulatePlan(task.id), 900);
    }
    return task;
  },

  approvePlan: (taskId) => {
    const connected = get().bridgeConnected;
    set((s) => {
      const t = s.tasks[taskId];
      if (!t || !t.plan) return s;
      const plan = { ...t.plan, approvedAt: nowISO() };
      const activity: ActivityEvent = {
        id: uid(),
        kind: "approval_resolved",
        title: "Plan approved",
        timestamp: nowISO(),
      };
      const next: Task = {
        ...t,
        plan,
        status: "running",
        activity: [...t.activity, activity],
        updatedAt: nowISO(),
      };
      if (!connected) setTimeout(() => get()._simulateRun(taskId), 600);
      return { tasks: { ...s.tasks, [taskId]: next } };
    });
    if (connected) void bridge.approvePlan(taskId);
  },

  rejectPlan: (taskId) => {
    if (get().bridgeConnected) void bridge.rejectPlan(taskId);
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      return {
        tasks: { ...s.tasks, [taskId]: { ...t, status: "cancelled", updatedAt: nowISO() } },
      };
    });
  },

  editPlanStep: (taskId, stepId, updates) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t?.plan) return s;
      const steps = t.plan.steps.map((st) => (st.id === stepId ? { ...st, ...updates } : st));
      return {
        tasks: {
          ...s.tasks,
          [taskId]: {
            ...t,
            plan: { ...t.plan, steps, editedByUser: true },
            updatedAt: nowISO(),
          },
        },
      };
    }),

  cancelTask: (taskId) => {
    if (get().bridgeConnected) void bridge.cancel(taskId);
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      return { tasks: { ...s.tasks, [taskId]: { ...t, status: "cancelled", updatedAt: nowISO() } } };
    });
  },

  pauseTask: (taskId) => {
    if (get().bridgeConnected) void bridge.pause(taskId);
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      return { tasks: { ...s.tasks, [taskId]: { ...t, status: "paused", updatedAt: nowISO() } } };
    });
  },

  resumeTask: (taskId) => {
    if (get().bridgeConnected) void bridge.resume(taskId);
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      return { tasks: { ...s.tasks, [taskId]: { ...t, status: "running", updatedAt: nowISO() } } };
    });
  },

  advanceStep: (taskId) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t?.plan) return s;
      const steps = [...t.plan.steps];
      const idx = steps.findIndex((st) => st.status === "pending" || st.status === "running");
      if (idx === -1) {
        return {
          tasks: {
            ...s.tasks,
            [taskId]: { ...t, status: "done", updatedAt: nowISO() },
          },
        };
      }
      steps[idx] = { ...steps[idx], status: "done" };
      if (idx + 1 < steps.length) steps[idx + 1] = { ...steps[idx + 1], status: "running" };
      const status = steps.every((st) => st.status === "done") ? "done" : t.status;
      return {
        tasks: {
          ...s.tasks,
          [taskId]: {
            ...t,
            plan: { ...t.plan, steps },
            status,
            updatedAt: nowISO(),
          },
        },
      };
    }),

  addActivity: (taskId, event) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      return {
        tasks: {
          ...s.tasks,
          [taskId]: { ...t, activity: [...t.activity, event], updatedAt: nowISO() },
        },
      };
    }),

  addArtifact: (taskId, artifact) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      return {
        tasks: {
          ...s.tasks,
          [taskId]: { ...t, artifacts: [...t.artifacts, artifact], updatedAt: nowISO() },
        },
      };
    }),

  resolveApproval: (taskId, approvalId, approved) => {
    if (get().bridgeConnected) void bridge.resolveApproval(taskId, approvalId, approved);
    return set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      const approvals = t.approvals.map((a) =>
        a.id === approvalId
          ? { ...a, status: approved ? "approved" as const : "rejected" as const, resolvedAt: nowISO() }
          : a
      );
      const activity: ActivityEvent = {
        id: uid(),
        kind: "approval_resolved",
        title: approved ? "Tool call approved" : "Tool call rejected",
        timestamp: nowISO(),
        approvalId,
      };
      return {
        tasks: {
          ...s.tasks,
          [taskId]: {
            ...t,
            approvals,
            activity: [...t.activity, activity],
            status: approved ? "running" : "paused",
            updatedAt: nowISO(),
          },
        },
      };
    });
  },

  addSteer: (taskId, text) => {
    if (get().bridgeConnected) void bridge.steer(taskId, text);
    return set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      const steer: SteerMessage = { id: uid(), text, timestamp: nowISO() };
      const activity: ActivityEvent = {
        id: uid(),
        kind: "steer",
        title: "You steered the task",
        detail: text,
        timestamp: nowISO(),
      };
      return {
        tasks: {
          ...s.tasks,
          [taskId]: {
            ...t,
            steer: [...t.steer, steer],
            activity: [...t.activity, activity],
            updatedAt: nowISO(),
          },
        },
      };
    });
  },

  requestToolApproval: (taskId, toolCall, summary, risk) =>
    set((s) => {
      const t = s.tasks[taskId];
      if (!t) return s;
      const approval: Approval = {
        id: uid(),
        kind: "tool",
        status: "pending",
        summary,
        risk,
        createdAt: nowISO(),
        toolCallId: toolCall.id,
      };
      const activity: ActivityEvent = {
        id: uid(),
        kind: "approval_requested",
        title: `Approval needed: ${toolCall.name}`,
        detail: summary,
        timestamp: nowISO(),
        approvalId: approval.id,
        toolCallId: toolCall.id,
      };
      return {
        tasks: {
          ...s.tasks,
          [taskId]: {
            ...t,
            approvals: [...t.approvals, approval],
            toolCalls: { ...t.toolCalls, [toolCall.id]: toolCall },
            activity: [...t.activity, activity],
            status: "awaiting_approval",
            updatedAt: nowISO(),
          },
        },
      };
    }),

  upsertFileEdit: (edit) =>
    set((s) => {
      const t = s.tasks[edit.taskId];
      if (!t) return s;
      const fileEdits = { ...(t.fileEdits ?? {}), [edit.id]: { ...(t.fileEdits?.[edit.id] ?? {}), ...edit } };
      const order = t.fileEditOrder ?? [];
      const fileEditOrder = order.includes(edit.id) ? order : [...order, edit.id];
      return {
        tasks: {
          ...s.tasks,
          [edit.taskId]: { ...t, fileEdits, fileEditOrder, updatedAt: nowISO() },
        },
      };
    }),

  setFileEditStatus: (taskId, editId, status, error) =>
    set((s) => {
      const t = s.tasks[taskId];
      const existing = t?.fileEdits?.[editId];
      if (!t || !existing) return s;
      const updated: FileEdit = {
        ...existing,
        status,
        error,
        resolvedAt: status === "pending" ? existing.resolvedAt : nowISO(),
      };
      return {
        tasks: {
          ...s.tasks,
          [taskId]: {
            ...t,
            fileEdits: { ...t.fileEdits, [editId]: updated },
            updatedAt: nowISO(),
          },
        },
      };
    }),

  approveFileEdit: (taskId, editId) => {
    const t = get().tasks[taskId];
    const edit = t?.fileEdits?.[editId];
    if (!edit) return;
    if (edit.approvalId) {
      get().resolveApproval(taskId, edit.approvalId, true);
    }
    get().setFileEditStatus(taskId, editId, "applied");
  },

  rejectFileEdit: (taskId, editId) => {
    const t = get().tasks[taskId];
    const edit = t?.fileEdits?.[editId];
    if (!edit) return;
    if (edit.approvalId) {
      get().resolveApproval(taskId, edit.approvalId, false);
    }
    get().setFileEditStatus(taskId, editId, "rejected");
  },

  approveAllFileEdits: (taskId) => {
    const t = get().tasks[taskId];
    if (!t?.fileEdits) return;
    for (const id of t.fileEditOrder ?? []) {
      const e = t.fileEdits[id];
      if (e?.status === "pending") get().approveFileEdit(taskId, id);
    }
  },

  revertFileEdit: (taskId, editId) => {
    if (get().bridgeConnected) void bridge.revertFileEdit(taskId, editId);
    get().setFileEditStatus(taskId, editId, "reverted");
  },

  setActiveFileEdit: (id) => set((s) => ({ ui: { ...s.ui, activeFileEditId: id } })),
  setArtifactsTab: (tab) => set((s) => ({ ui: { ...s.ui, artifactsTab: tab } })),

  createRoutine: (r) => {
    const routine: Routine = { ...r, id: uid(), createdAt: nowISO() };
    set((s) => ({ routines: { ...s.routines, [routine.id]: routine } }));
    if (get().bridgeConnected) void bridge.createRoutine(r);
    return routine;
  },
  updateRoutine: (id, updates) => {
    if (get().bridgeConnected) void bridge.updateRoutine(id, updates);
    set((s) => {
      const r = s.routines[id];
      if (!r) return s;
      return { routines: { ...s.routines, [id]: { ...r, ...updates } } };
    });
  },
  deleteRoutine: (id) => {
    if (get().bridgeConnected) void bridge.deleteRoutine(id);
    set((s) => {
      const { [id]: _, ...rest } = s.routines;
      return { routines: rest };
    });
  },

  setProvider: (p) => set({ selectedProvider: p }),
  setModel: (m) => set({ selectedModel: m }),
  setTemperature: (t) => set({ temperature: t }),
  setIsConnected: (c) => set({ isConnected: c }),

  // Internal simulation helpers — exposed on the store so mock flows work without a backend.
  _simulatePlan: (taskId: string) => {
    const { tasks } = get();
    const t = tasks[taskId];
    if (!t || t.status !== "planning") return;
    const plan = {
      steps: [
        {
          id: uid(),
          title: "Gather context",
          detail: "Read relevant files and project instructions.",
          status: "pending" as const,
          toolCallIds: [],
        },
        {
          id: uid(),
          title: "Draft approach",
          detail: "Outline the changes needed to satisfy the request.",
          status: "pending" as const,
          toolCallIds: [],
        },
        {
          id: uid(),
          title: "Implement changes",
          detail: "Apply edits and run verifications.",
          status: "pending" as const,
          toolCallIds: [],
        },
      ],
    };
    const activity: ActivityEvent = {
      id: uid(),
      kind: "note",
      title: "Plan ready for approval",
      timestamp: nowISO(),
    };
    set((s) => ({
      tasks: {
        ...s.tasks,
        [taskId]: {
          ...s.tasks[taskId],
          plan,
          status: "awaiting_approval",
          activity: [...s.tasks[taskId].activity, activity],
          updatedAt: nowISO(),
        },
      },
    }));
  },

  _simulateRun: (taskId: string) => {
    const tick = () => {
      const t = get().tasks[taskId];
      if (!t?.plan || t.status !== "running") return;
      const idx = t.plan.steps.findIndex((s) => s.status !== "done");
      if (idx === -1) {
        set((s) => ({
          tasks: { ...s.tasks, [taskId]: { ...s.tasks[taskId], status: "done", updatedAt: nowISO() } },
        }));
        return;
      }
      const step = t.plan.steps[idx];
      // Start the step
      set((s) => {
        const cur = s.tasks[taskId];
        const steps = cur.plan!.steps.map((st, i) =>
          i === idx ? { ...st, status: "running" as const } : st
        );
        const activity: ActivityEvent = {
          id: uid(),
          kind: "step_started",
          title: `Started: ${step.title}`,
          timestamp: nowISO(),
          stepId: step.id,
        };
        return {
          tasks: {
            ...s.tasks,
            [taskId]: { ...cur, plan: { ...cur.plan!, steps }, activity: [...cur.activity, activity] },
          },
        };
      });
      // For the middle step, simulate a tool-approval gate.
      if (idx === 1 && !t.approvals.some((a) => a.kind === "tool")) {
        setTimeout(() => {
          const toolCall: ToolCall = {
            id: uid(),
            name: "exec",
            input: { command: "npm install" },
            status: "awaiting_approval",
            requiresConfirmation: true,
          };
          get().requestToolApproval(
            taskId,
            toolCall,
            "Run `npm install` to fetch new dependencies.",
            "medium"
          );
        }, 1400);
        return;
      }
      // Complete the step after a delay
      setTimeout(() => {
        set((s) => {
          const cur = s.tasks[taskId];
          if (!cur?.plan) return s;
          const steps = cur.plan.steps.map((st, i) =>
            i === idx ? { ...st, status: "done" as const } : st
          );
          const allDone = steps.every((st) => st.status === "done");
          const activity: ActivityEvent = {
            id: uid(),
            kind: "step_completed",
            title: `Completed: ${step.title}`,
            timestamp: nowISO(),
            stepId: step.id,
          };
          const extraActivity: ActivityEvent[] = [];
          const extraArtifacts: Artifact[] = [];
          if (idx === 2) {
            const artifact: Artifact = {
              id: uid(),
              kind: "diff",
              name: "src/App.tsx",
              path: "src/App.tsx",
              preview: "+ task-first router\n- three-panel shell",
              createdAt: nowISO(),
            };
            extraArtifacts.push(artifact);
            extraActivity.push({
              id: uid(),
              kind: "file_edit",
              title: "Edited src/App.tsx",
              detail: "+ task-first router, - three-panel shell",
              timestamp: nowISO(),
              artifactId: artifact.id,
            });
          }
          return {
            tasks: {
              ...s.tasks,
              [taskId]: {
                ...cur,
                plan: { ...cur.plan, steps },
                activity: [...cur.activity, activity, ...extraActivity],
                artifacts: [...cur.artifacts, ...extraArtifacts],
                status: allDone ? "done" : cur.status,
                updatedAt: nowISO(),
              },
            },
          };
        });
        setTimeout(tick, 800);
      }, 1600);
    };
    tick();
  },
}));
