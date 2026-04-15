import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PermissionChecker } from "./checker.js";
import type { ToolPolicy } from "./types.js";

const writePolicy: ToolPolicy = {
  name: "write",
  inspect: (input, cwd) => ({
    effectivePaths: [join(cwd, (input.file_path as string) ?? "")],
    category: "write",
    dangerLevel: "med",
  }),
};

const readPolicy: ToolPolicy = {
  name: "read",
  inspect: (input, cwd) => ({
    effectivePaths: [join(cwd, (input.file_path as string) ?? "")],
    category: "read",
    dangerLevel: "low",
  }),
};

const execPolicy: ToolPolicy = {
  name: "exec",
  inspect: (input) => {
    const cmd = (input.cmd as string) ?? "";
    const firstTwo = cmd.split(/\s+/).slice(0, 2).join(" ");
    return {
      commandPrefix: firstTwo,
      category: "shell",
      dangerLevel: "med",
    };
  },
};

const policies = { write: writePolicy, read: readPolicy, exec: execPolicy };

function makeTempProject(): string {
  return mkdtempSync(join(tmpdir(), "perm-test-"));
}

test("plan mode blocks write tools", () => {
  const root = makeTempProject();
  const c = new PermissionChecker({ projectRoot: root, policies, mode: "plan", disableWatch: true });
  const dec = c.check({ toolName: "write", input: { file_path: "a.ts" }, cwd: root });
  assert.equal(dec.outcome, "deny");
  c.close();
  rmSync(root, { recursive: true, force: true });
});

test("plan mode allows read tools", () => {
  const root = makeTempProject();
  const c = new PermissionChecker({ projectRoot: root, policies, mode: "plan", disableWatch: true });
  const dec = c.check({ toolName: "read", input: { file_path: "a.ts" }, cwd: root });
  assert.equal(dec.outcome, "allow");
  c.close();
  rmSync(root, { recursive: true, force: true });
});

test("bypassPermissions allows everything", () => {
  const root = makeTempProject();
  const c = new PermissionChecker({
    projectRoot: root,
    policies,
    mode: "bypassPermissions",
    disableWatch: true,
  });
  const dec = c.check({ toolName: "exec", input: { cmd: "rm -rf /" }, cwd: root });
  assert.equal(dec.outcome, "allow");
  c.close();
  rmSync(root, { recursive: true, force: true });
});

test("acceptEdits auto-allows writes", () => {
  const root = makeTempProject();
  const c = new PermissionChecker({
    projectRoot: root,
    policies,
    mode: "acceptEdits",
    disableWatch: true,
  });
  const dec = c.check({ toolName: "write", input: { file_path: "a.ts" }, cwd: root });
  assert.equal(dec.outcome, "allow");
  c.close();
  rmSync(root, { recursive: true, force: true });
});

test("default mode auto-allows low-risk reads", () => {
  const root = makeTempProject();
  const c = new PermissionChecker({
    projectRoot: root,
    policies,
    mode: "default",
    disableWatch: true,
  });
  const dec = c.check({ toolName: "read", input: { file_path: "a.ts" }, cwd: root });
  assert.equal(dec.outcome, "allow");
  c.close();
  rmSync(root, { recursive: true, force: true });
});

test("default mode asks for writes when no rule matches", () => {
  const root = makeTempProject();
  const c = new PermissionChecker({
    projectRoot: root,
    policies,
    mode: "default",
    disableWatch: true,
  });
  const dec = c.check({ toolName: "write", input: { file_path: "a.ts" }, cwd: root });
  assert.equal(dec.outcome, "ask");
  c.close();
  rmSync(root, { recursive: true, force: true });
});

test("project config rule is loaded and applied", () => {
  const root = makeTempProject();
  mkdirSync(join(root, ".lobs-companion"), { recursive: true });
  writeFileSync(
    join(root, ".lobs-companion", "permissions.json"),
    JSON.stringify({
      rules: [{ tool: "write", path: "**/*.ts", action: "allow", id: "proj-allow-ts" }],
    }),
    "utf-8",
  );
  const c = new PermissionChecker({
    projectRoot: root,
    policies,
    mode: "default",
    disableWatch: true,
  });
  const dec = c.check({ toolName: "write", input: { file_path: "a.ts" }, cwd: root });
  assert.equal(dec.outcome, "allow");
  assert.equal(dec.matchedRule?.tier, "project");
  c.close();
  rmSync(root, { recursive: true, force: true });
});

test("session grant via addSessionRule persists in memory", () => {
  const root = makeTempProject();
  const c = new PermissionChecker({
    projectRoot: root,
    policies,
    mode: "default",
    disableWatch: true,
  });
  const first = c.check({ toolName: "write", input: { file_path: "a.ts" }, cwd: root });
  assert.equal(first.outcome, "ask");
  c.addSessionRule({ tool: "write", path: "**/*.ts", action: "allow" });
  const second = c.check({ toolName: "write", input: { file_path: "a.ts" }, cwd: root });
  assert.equal(second.outcome, "allow");
  assert.equal(second.matchedRule?.tier, "session");
  c.close();
  rmSync(root, { recursive: true, force: true });
});

test("promoteSessionRule writes to project config", () => {
  const root = makeTempProject();
  const c = new PermissionChecker({
    projectRoot: root,
    policies,
    mode: "default",
    disableWatch: true,
  });
  c.promoteSessionRule({ tool: "exec", commandPrefix: "git status", action: "allow" });
  const dec = c.check({ toolName: "exec", input: { cmd: "git status" }, cwd: root });
  assert.equal(dec.outcome, "allow");
  c.close();
  rmSync(root, { recursive: true, force: true });
});

test("path resolution uses cwd for relative paths", () => {
  const root = makeTempProject();
  const c = new PermissionChecker({
    projectRoot: root,
    policies,
    mode: "default",
    disableWatch: true,
  });
  c.addSessionRule({ tool: "write", path: `${root}/**`, action: "allow" });
  const dec = c.check({ toolName: "write", input: { file_path: "sub/a.ts" }, cwd: root });
  assert.equal(dec.outcome, "allow");
  c.close();
  rmSync(root, { recursive: true, force: true });
});

test("project deny beats global allow (cross-tier deny)", () => {
  const root = makeTempProject();
  mkdirSync(join(root, ".lobs-companion"), { recursive: true });
  writeFileSync(
    join(root, ".lobs-companion", "permissions.json"),
    JSON.stringify({
      rules: [{ tool: "write", path: "**/secret.*", action: "deny" }],
    }),
    "utf-8",
  );
  const c = new PermissionChecker({
    projectRoot: root,
    policies,
    mode: "default",
    disableWatch: true,
    toolDefaults: [{ tool: "write", path: "**", action: "allow" }],
  });
  c.addSessionRule({ tool: "write", path: "**", action: "allow" });
  const dec = c.check({ toolName: "write", input: { file_path: "secret.env" }, cwd: root });
  assert.equal(dec.outcome, "deny");
  c.close();
  rmSync(root, { recursive: true, force: true });
});
