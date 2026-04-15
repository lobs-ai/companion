import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// task-store reads ~/.lobs-companion at module load, so we must override HOME
// before the first import. All tests in this file share one tmp home.

let tmpHome: string;
type Store = typeof import("./task-store.js");
let store: Store;

beforeAll(async () => {
  tmpHome = mkdtempSync(join(tmpdir(), "companion-test-"));
  process.env.HOME = tmpHome;
  store = await import("./task-store.js");
});

afterAll(() => {
  if (tmpHome && existsSync(tmpHome)) rmSync(tmpHome, { recursive: true, force: true });
});

describe("task-store: projects", () => {
  it("create → list round-trips", () => {
    const p = store.createProject({
      name: "demo",
      rootPath: "/tmp/demo",
      description: "",
      instructions: "",
      filesWatched: [],
    });
    expect(p.id).toMatch(/^proj-/);
    expect(p.createdAt).toBe(p.lastActiveAt);

    const all = store.listProjects();
    expect(all.find((x) => x.id === p.id)).toBeTruthy();
  });

  it("update merges fields and preserves id", () => {
    const p = store.createProject({
      name: "before",
      rootPath: "/tmp/x",
      description: "",
      instructions: "",
      filesWatched: [],
    });
    const updated = store.updateProject(p.id, { name: "after", description: "new" });
    expect(updated).not.toBeNull();
    expect(updated!.id).toBe(p.id);
    expect(updated!.name).toBe("after");
    expect(updated!.description).toBe("new");
    expect(updated!.rootPath).toBe("/tmp/x");
  });

  it("update returns null for missing id", () => {
    expect(store.updateProject("nope", { name: "x" })).toBeNull();
  });
});

describe("task-store: tasks", () => {
  it("creates with defaulted title from prompt", () => {
    const t = store.createTask({
      projectId: "proj-x",
      prompt: "write a thing".repeat(20),
    });
    expect(t.id).toMatch(/^task-/);
    expect(t.status).toBe("planning");
    expect(t.title.length).toBeLessThanOrEqual(60);
    expect(store.getTask(t.id)?.id).toBe(t.id);
  });

  it("honors an explicit id", () => {
    const t = store.createTask({ id: "task-fixed", projectId: "p", prompt: "x" });
    expect(t.id).toBe("task-fixed");
    expect(store.getTask("task-fixed")).toBeTruthy();
  });

  it("falls back to 'Untitled task' for empty prompt", () => {
    const t = store.createTask({ projectId: "p", prompt: "" });
    expect(t.title).toBe("Untitled task");
  });
});

describe("task-store: routines", () => {
  it("create → update → delete", () => {
    const r = store.createRoutine({
      projectId: "p",
      title: "morning",
      promptTemplate: "hello",
      cron: "0 8 * * *",
      autoApprovePlan: false,
      enabled: true,
    });
    expect(r.id).toMatch(/^routine-/);

    const u = store.updateRoutine(r.id, { enabled: false });
    expect(u!.enabled).toBe(false);

    store.deleteRoutine(r.id);
    expect(store.listRoutines().find((x) => x.id === r.id)).toBeUndefined();
  });

  it("updateRoutine returns null for missing id", () => {
    expect(store.updateRoutine("nope", { enabled: false })).toBeNull();
  });

  it("deleteRoutine is a no-op for missing id", () => {
    expect(() => store.deleteRoutine("ghost")).not.toThrow();
  });
});
