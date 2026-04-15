import { describe, it, expect } from "vitest";
import { classifyToolCall } from "./bridge-protocol.js";
import type {
  FrontendToRuntimeMessage,
  RuntimeToFrontendMessage,
} from "./task-protocol.js";

describe("classifyToolCall", () => {
  it("flags dangerous tools regardless of args", () => {
    const r = classifyToolCall("rm", {});
    expect(r.requiresConfirmation).toBe(true);
  });

  it("flags write tools when they carry a path", () => {
    expect(classifyToolCall("write", { file_path: "/tmp/x" }).requiresConfirmation).toBe(true);
    expect(classifyToolCall("edit", { path: "/tmp/x" }).requiresConfirmation).toBe(true);
  });

  it("always flags shell execution", () => {
    expect(classifyToolCall("exec", { cmd: "ls" }).requiresConfirmation).toBe(true);
    expect(classifyToolCall("bash", { cmd: "ls" }).requiresConfirmation).toBe(true);
  });

  it("does not flag read-only tools", () => {
    expect(classifyToolCall("read", { path: "/tmp/x" }).requiresConfirmation).toBe(false);
    expect(classifyToolCall("grep", { pattern: "foo" }).requiresConfirmation).toBe(false);
  });
});

describe("task-protocol message round-trip", () => {
  function roundTrip<T>(msg: T): T {
    const line = JSON.stringify(msg) + "\n";
    expect(line.endsWith("\n")).toBe(true);
    const parsed = JSON.parse(line.trim()) as T;
    return parsed;
  }

  it("round-trips task_tool_call", () => {
    const msg: RuntimeToFrontendMessage = {
      type: "task_tool_call",
      params: {
        taskId: "t1",
        toolCallId: "tc1",
        stepId: "s1",
        name: "read",
        input: { file_path: "/a" },
        status: "running",
      },
    };
    expect(roundTrip(msg)).toEqual(msg);
  });

  it("round-trips task_tool_progress", () => {
    const msg: RuntimeToFrontendMessage = {
      type: "task_tool_progress",
      params: {
        taskId: "t1",
        toolCallId: "tc1",
        chunk: "hello",
        stream: "stdout",
        seq: 0,
      },
    };
    expect(roundTrip(msg)).toEqual(msg);
  });

  it("round-trips task_tool_result", () => {
    const msg: RuntimeToFrontendMessage = {
      type: "task_tool_result",
      params: {
        taskId: "t1",
        toolCallId: "tc1",
        status: "succeeded",
        output: "ok",
        outputTruncated: false,
        isError: false,
        durationMs: 12,
      },
    };
    expect(roundTrip(msg)).toEqual(msg);
  });

  it("round-trips task_tool_error", () => {
    const msg: RuntimeToFrontendMessage = {
      type: "task_tool_error",
      params: {
        taskId: "t1",
        toolCallId: "tc1",
        code: "tool_exception",
        message: "boom",
        retryable: false,
      },
    };
    expect(roundTrip(msg)).toEqual(msg);
  });

  it("round-trips task_tool_cancel (frontend→runtime)", () => {
    const msg: FrontendToRuntimeMessage = {
      type: "task_tool_cancel",
      params: { taskId: "t1", toolCallId: "tc1" },
    };
    expect(roundTrip(msg)).toEqual(msg);
  });
});
