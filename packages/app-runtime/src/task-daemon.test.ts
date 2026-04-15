import { describe, it, expect } from "vitest";
import { synthesizeSideEffects } from "./task-daemon.js";

describe("synthesizeSideEffects", () => {
  it("tags write with filesWritten", () => {
    const e = synthesizeSideEffects("write", { file_path: "/tmp/a.txt" });
    expect(e?.filesWritten).toEqual(["/tmp/a.txt"]);
  });

  it("tags edit with filesEdited", () => {
    const e = synthesizeSideEffects("edit", { path: "/tmp/a.txt" });
    expect(e?.filesEdited).toEqual(["/tmp/a.txt"]);
  });

  it("tags rm as filesDeleted", () => {
    const e = synthesizeSideEffects("rm", { path: "/tmp/a.txt" });
    expect(e?.filesDeleted).toEqual(["/tmp/a.txt"]);
  });

  it("returns undefined for read-only tools", () => {
    expect(synthesizeSideEffects("read", { path: "/x" })).toBeUndefined();
    expect(synthesizeSideEffects("grep", { pattern: "x" })).toBeUndefined();
  });

  it("preserves existing side-effects (e.g., newCwd)", () => {
    const e = synthesizeSideEffects("write", { file_path: "/a" }, { newCwd: "/b" });
    expect(e?.newCwd).toBe("/b");
    expect(e?.filesWritten).toEqual(["/a"]);
  });
});
