/**
 * Task/project/routine persistence — JSON files under ~/.lobs-companion/.
 *
 * Simple enough for v1: one JSON file per entity, no schema migration. Swap for
 * SQLite when we need query performance or concurrent writers.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, unlinkSync } from "node:fs";
import { resolve, join } from "node:path";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";
import type { ProjectRecord, RoutineRecord, TaskRecord } from "./task-protocol.js";

const COMPANION_HOME = resolve(homedir(), ".lobs-companion");
const TASKS_DIR = join(COMPANION_HOME, "tasks");
const PROJECTS_DIR = join(COMPANION_HOME, "projects");
const ROUTINES_DIR = join(COMPANION_HOME, "routines");

function ensureDir(p: string): void {
  if (!existsSync(p)) mkdirSync(p, { recursive: true });
}

function readJSON<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, "utf-8")) as T;
  } catch {
    return null;
  }
}

function writeJSON(path: string, value: unknown): void {
  writeFileSync(path, JSON.stringify(value, null, 2));
}

function listJSON<T>(dir: string): T[] {
  if (!existsSync(dir)) return [];
  const out: T[] = [];
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".json")) continue;
    const v = readJSON<T>(join(dir, f));
    if (v) out.push(v);
  }
  return out;
}

// ── Projects ──

export function listProjects(): ProjectRecord[] {
  return listJSON<ProjectRecord>(PROJECTS_DIR);
}

export function saveProject(p: ProjectRecord): void {
  ensureDir(PROJECTS_DIR);
  writeJSON(join(PROJECTS_DIR, `${p.id}.json`), p);
}

export function createProject(
  input: Omit<ProjectRecord, "id" | "createdAt" | "lastActiveAt">,
): ProjectRecord {
  const now = new Date().toISOString();
  const project: ProjectRecord = {
    ...input,
    id: `proj-${randomUUID().slice(0, 8)}`,
    createdAt: now,
    lastActiveAt: now,
  };
  saveProject(project);
  return project;
}

export function updateProject(id: string, updates: Partial<ProjectRecord>): ProjectRecord | null {
  const all = listProjects();
  const current = all.find((p) => p.id === id);
  if (!current) return null;
  const next: ProjectRecord = { ...current, ...updates, id };
  saveProject(next);
  return next;
}

// ── Tasks ──

export function listTasks(): TaskRecord[] {
  return listJSON<TaskRecord>(TASKS_DIR);
}

export function getTask(id: string): TaskRecord | null {
  return readJSON<TaskRecord>(join(TASKS_DIR, `${id}.json`));
}

export function saveTask(t: TaskRecord): void {
  ensureDir(TASKS_DIR);
  writeJSON(join(TASKS_DIR, `${t.id}.json`), t);
}

export function createTask(input: {
  projectId: string;
  prompt: string;
  title?: string;
  routineId?: string;
  id?: string;
}): TaskRecord {
  const now = new Date().toISOString();
  const task: TaskRecord = {
    id: input.id ?? `task-${randomUUID().slice(0, 8)}`,
    projectId: input.projectId,
    title: input.title ?? (input.prompt.slice(0, 60) || "Untitled task"),
    prompt: input.prompt,
    status: "planning",
    artifacts: [],
    approvals: [],
    createdAt: now,
    updatedAt: now,
    routineId: input.routineId,
  };
  saveTask(task);
  return task;
}

// ── Routines ──

export function listRoutines(): RoutineRecord[] {
  return listJSON<RoutineRecord>(ROUTINES_DIR);
}

export function saveRoutine(r: RoutineRecord): void {
  ensureDir(ROUTINES_DIR);
  writeJSON(join(ROUTINES_DIR, `${r.id}.json`), r);
}

export function createRoutine(input: Omit<RoutineRecord, "id" | "createdAt">): RoutineRecord {
  const routine: RoutineRecord = {
    ...input,
    id: `routine-${randomUUID().slice(0, 8)}`,
    createdAt: new Date().toISOString(),
  };
  saveRoutine(routine);
  return routine;
}

export function updateRoutine(id: string, updates: Partial<RoutineRecord>): RoutineRecord | null {
  const all = listRoutines();
  const current = all.find((r) => r.id === id);
  if (!current) return null;
  const next: RoutineRecord = { ...current, ...updates, id };
  saveRoutine(next);
  return next;
}

export function deleteRoutine(id: string): void {
  const p = join(ROUTINES_DIR, `${id}.json`);
  if (existsSync(p)) unlinkSync(p);
}
