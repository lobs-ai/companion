import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, existsSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AuditLogger, redactString, redactValue, rotate } from "./audit.js";

test("redactString masks TOKEN=, PASSWORD=, Bearer ...", () => {
  assert.equal(redactString("TOKEN=abc123 foo"), "TOKEN=[REDACTED] foo");
  assert.equal(redactString("PASSWORD=hunter2"), "PASSWORD=[REDACTED]");
  assert.equal(redactString("Authorization: Bearer abc.def.ghi"), "Authorization: Bearer [REDACTED]");
});

test("redactValue recursively redacts", () => {
  const v = redactValue({ env: { TOKEN: "x", inner: "PASSWORD=yyy" }, list: ["Bearer zzz"] });
  assert.deepEqual(v, {
    env: { TOKEN: "x", inner: "PASSWORD=[REDACTED]" },
    list: ["Bearer [REDACTED]"],
  });
});

test("AuditLogger writes JSONL and redacts secrets", () => {
  const dir = mkdtempSync(join(tmpdir(), "audit-test-"));
  const path = join(dir, "audit.log");
  const logger = new AuditLogger({ path });
  logger.log({
    ts: "2026-04-15T00:00:00Z",
    tool: "exec",
    decision: "allow",
    mode: "default",
    reason: "TOKEN=abc matched",
    input: { cmd: "curl -H 'Authorization: Bearer secrettoken'" },
    inspection: { commandPrefix: "curl -H", category: "shell", dangerLevel: "med" },
  });
  const content = readFileSync(path, "utf-8");
  assert.ok(content.endsWith("\n"));
  const entry = JSON.parse(content.trim());
  assert.equal(entry.reason, "TOKEN=[REDACTED] matched");
  assert.ok(entry.input.cmd.includes("Bearer [REDACTED]"));
  rmSync(dir, { recursive: true, force: true });
});

test("rotation: when size exceeds maxBytes, rotate creates .1", () => {
  const dir = mkdtempSync(join(tmpdir(), "audit-rot-"));
  const path = join(dir, "audit.log");
  // Pre-fill with >10 bytes.
  writeFileSync(path, "x".repeat(50), "utf-8");
  const logger = new AuditLogger({ path, maxBytes: 20, keep: 5 });
  logger.log({
    ts: "2026-04-15",
    tool: "read",
    decision: "allow",
    mode: "default",
    reason: "ok",
    input: {},
    inspection: { category: "read", dangerLevel: "low" },
  });
  assert.ok(existsSync(path + ".1"));
  assert.ok(existsSync(path));
  // New file contains just the one new entry.
  const lines = readFileSync(path, "utf-8").trim().split("\n");
  assert.equal(lines.length, 1);
  rmSync(dir, { recursive: true, force: true });
});

test("rotation shifts .1→.2, drops oldest past keep", () => {
  const dir = mkdtempSync(join(tmpdir(), "audit-shift-"));
  const path = join(dir, "audit.log");
  writeFileSync(path, "current", "utf-8");
  writeFileSync(path + ".1", "one", "utf-8");
  writeFileSync(path + ".2", "two", "utf-8");
  writeFileSync(path + ".3", "three-oldest", "utf-8");
  rotate(path, 3);
  // current → .1; .1 → .2; .2 → .3; .3 dropped
  assert.equal(readFileSync(path + ".1", "utf-8"), "current");
  assert.equal(readFileSync(path + ".2", "utf-8"), "one");
  assert.equal(readFileSync(path + ".3", "utf-8"), "two");
  assert.ok(!existsSync(path));
  rmSync(dir, { recursive: true, force: true });
});
