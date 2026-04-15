import { describe, it, expect } from "vitest";
import { classifyToolCall } from "./bridge-protocol.js";

describe("classifyToolCall", () => {
  it("flags dangerous tools regardless of args", () => {
    const r = classifyToolCall("rm", {});
    expect(r.requiresConfirmation).toBe(true);
    expect(r.reason).toMatch(/dangerous/i);
  });

  it("flags write tools when they carry a path", () => {
    expect(classifyToolCall("write", { file_path: "/tmp/x" }).requiresConfirmation).toBe(true);
    expect(classifyToolCall("edit", { path: "/tmp/x" }).requiresConfirmation).toBe(true);
    expect(classifyToolCall("write", { output_path: "/tmp/x" }).requiresConfirmation).toBe(true);
  });

  it("does not flag write tools without a path", () => {
    // Pathological but documents current behavior — classification relies on
    // a path field being present.
    expect(classifyToolCall("write", {}).requiresConfirmation).toBe(false);
  });

  it("always flags shell execution", () => {
    expect(classifyToolCall("exec", { cmd: "ls" }).requiresConfirmation).toBe(true);
    expect(classifyToolCall("bash", { cmd: "ls" }).requiresConfirmation).toBe(true);
    expect(classifyToolCall("shell", {}).requiresConfirmation).toBe(true);
  });

  it("does not flag read-only tools", () => {
    expect(classifyToolCall("read", { path: "/tmp/x" }).requiresConfirmation).toBe(false);
    expect(classifyToolCall("grep", { pattern: "foo" }).requiresConfirmation).toBe(false);
    expect(classifyToolCall("ls", {}).requiresConfirmation).toBe(false);
    expect(classifyToolCall("glob", {}).requiresConfirmation).toBe(false);
  });

  it("returns empty reason for safe tools", () => {
    const r = classifyToolCall("read", { path: "/tmp/x" });
    expect(r.reason).toBe("");
  });
});
