import type { Project, Task, Routine } from "../types";

const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

export function seedProjects(): Record<string, Project> {
  const p1: Project = {
    id: "proj-companion",
    name: "Lobs Companion",
    rootPath: "~/other/lobs/companion",
    description: "Task-first Mac AI companion. This app.",
    instructions:
      "# Companion\n\nBuilt on Tauri + React + the agentic packages.\nPrefer native feel, dark glass aesthetic, indigo accent.",
    filesWatched: ["AGENTS.md", "README.md", "SPEC.md"],
    color: "#6366F1",
    createdAt: iso(-1000 * 60 * 60 * 24 * 12),
    lastActiveAt: iso(-1000 * 60 * 5),
  };
  const p2: Project = {
    id: "proj-paw",
    name: "paw-hub",
    rootPath: "~/paw/paw-hub",
    description: "Backend services for Paw.",
    instructions: "# paw-hub\n\nPython + FastAPI. Tests live under `tests/`.",
    filesWatched: ["AGENTS.md", "README.md"],
    color: "#10B981",
    createdAt: iso(-1000 * 60 * 60 * 24 * 60),
    lastActiveAt: iso(-1000 * 60 * 60 * 26),
  };
  const p3: Project = {
    id: "proj-thesis",
    name: "Thesis",
    rootPath: "~/writing/thesis",
    description: "Academic writing and research notes.",
    instructions: "# Thesis\n\nCitations in Zotero. Draft in LaTeX.",
    filesWatched: ["outline.md", "sources.bib"],
    color: "#F59E0B",
    createdAt: iso(-1000 * 60 * 60 * 24 * 90),
    lastActiveAt: iso(-1000 * 60 * 60 * 24 * 3),
  };
  return { [p1.id]: p1, [p2.id]: p2, [p3.id]: p3 };
}

export function seedTasks(): Record<string, Task> {
  const t1: Task = {
    id: "task-welcome",
    projectId: "proj-companion",
    title: "Draft release notes for v0.2",
    prompt: "Draft release notes for v0.2 based on recent commits and the SPEC.",
    status: "done",
    plan: {
      approvedAt: iso(-1000 * 60 * 60),
      steps: [
        { id: "s1", title: "Collect commits since v0.1", status: "done", toolCallIds: [] },
        { id: "s2", title: "Cluster by theme", status: "done", toolCallIds: [] },
        { id: "s3", title: "Write release notes", status: "done", toolCallIds: [] },
      ],
    },
    activity: [
      { id: "e1", kind: "note", title: "Task created", timestamp: iso(-1000 * 60 * 90) },
      { id: "e2", kind: "step_completed", title: "Completed: Collect commits", timestamp: iso(-1000 * 60 * 70) },
      { id: "e3", kind: "step_completed", title: "Completed: Cluster by theme", timestamp: iso(-1000 * 60 * 50) },
      { id: "e4", kind: "step_completed", title: "Completed: Write release notes", timestamp: iso(-1000 * 60 * 40) },
    ],
    approvals: [],
    artifacts: [
      {
        id: "a1",
        kind: "markdown",
        name: "RELEASE_NOTES_v0.2.md",
        path: "RELEASE_NOTES_v0.2.md",
        preview: "# v0.2\n\n- Task-first UI\n- Plan-approval gate\n- Routines",
        createdAt: iso(-1000 * 60 * 40),
      },
    ],
    toolCalls: {},
    steer: [],
    createdAt: iso(-1000 * 60 * 90),
    updatedAt: iso(-1000 * 60 * 40),
  };

  const t2: Task = {
    id: "task-running",
    projectId: "proj-paw",
    title: "Triage failing tests on main",
    prompt: "Triage failing tests on main and propose fixes.",
    status: "running",
    plan: {
      approvedAt: iso(-1000 * 60 * 4),
      steps: [
        { id: "s1", title: "Run test suite", status: "done", toolCallIds: [] },
        { id: "s2", title: "Classify failures", status: "running", toolCallIds: [] },
        { id: "s3", title: "Draft fix proposals", status: "pending", toolCallIds: [] },
      ],
    },
    activity: [
      { id: "e1", kind: "note", title: "Task created", timestamp: iso(-1000 * 60 * 10) },
      { id: "e2", kind: "step_started", title: "Started: Run test suite", timestamp: iso(-1000 * 60 * 8) },
      { id: "e3", kind: "step_completed", title: "Completed: Run test suite", timestamp: iso(-1000 * 60 * 5) },
      { id: "e4", kind: "step_started", title: "Started: Classify failures", timestamp: iso(-1000 * 60 * 4) },
    ],
    approvals: [],
    artifacts: [],
    toolCalls: {},
    steer: [],
    createdAt: iso(-1000 * 60 * 10),
    updatedAt: iso(-1000 * 60 * 4),
  };

  return { [t1.id]: t1, [t2.id]: t2 };
}

export function seedRoutines(): Record<string, Routine> {
  const r1: Routine = {
    id: "routine-morning",
    projectId: "proj-companion",
    title: "Morning briefing",
    promptTemplate:
      "Summarize yesterday's commits, today's calendar, and any open tasks that need attention.",
    cron: "0 8 * * 1-5",
    autoApprovePlan: true,
    enabled: true,
    lastRunAt: iso(-1000 * 60 * 60 * 22),
    nextRunAt: iso(1000 * 60 * 60 * 14),
    createdAt: iso(-1000 * 60 * 60 * 24 * 8),
  };
  const r2: Routine = {
    id: "routine-weekly",
    projectId: "proj-paw",
    title: "Weekly dependency audit",
    promptTemplate: "Check for outdated dependencies and security advisories.",
    cron: "0 10 * * 1",
    autoApprovePlan: false,
    enabled: true,
    lastRunAt: iso(-1000 * 60 * 60 * 24 * 3),
    nextRunAt: iso(1000 * 60 * 60 * 24 * 4),
    createdAt: iso(-1000 * 60 * 60 * 24 * 40),
  };
  return { [r1.id]: r1, [r2.id]: r2 };
}
