import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TaskRecord, TaskToolCall } from "./task-protocol.js";

describe("TaskRecord.toolCalls shape", () => {
  it("accepts tool call records with the documented shape", () => {
    const call: TaskToolCall = {
      id: "tool-1",
      stepId: "step-1",
      name: "read",
      input: { file_path: "/x" },
      status: "running",
      startedAt: new Date().toISOString(),
    };
    const task: TaskRecord = {
      id: "t1",
      projectId: "p1",
      title: "x",
      prompt: "x",
      status: "running",
      artifacts: [],
      approvals: [],
      toolCalls: [call],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    expect(task.toolCalls?.[0].status).toBe("running");
  });

  it("supports terminal statuses", () => {
    const statuses: TaskToolCall["status"][] = [
      "running",
      "awaiting_approval",
      "succeeded",
      "failed",
      "rejected",
      "cancelled",
    ];
    for (const s of statuses) {
      const c: TaskToolCall = {
        id: "x",
        name: "n",
        input: {},
        status: s,
        startedAt: "now",
      };
      expect(c.status).toBe(s);
    }
  });
});

// Smoke test for transcript scaffolding: the engine's loadTranscript should
// gracefully return [] when the file is absent.
describe("transcript scaffolding", () => {
  let tmp: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "lc-tr-"));
  });
  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  it("no transcript yields empty array", async () => {
    const { TaskEngine } = await import("./task-engine.js");
    const engine = new TaskEngine({
      llm: {} as never,
      toolDefs: [],
      emit: () => {},
      resolveProject: () => null,
      executeTool: async () => ({ toolUseId: "", content: "", is_error: false }),
      transcriptDir: tmp,
    });
    expect(engine.loadTranscript("does-not-exist")).toEqual([]);
  });
});
