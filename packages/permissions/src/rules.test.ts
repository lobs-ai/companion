import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateRules } from "./rules.js";
import type { PermissionRule, ToolInspection } from "./types.js";

const writeInspection: ToolInspection = {
  effectivePaths: ["/proj/src/app.ts"],
  category: "write",
  dangerLevel: "med",
};

test("allow rule in tool-default matches", () => {
  const rules: PermissionRule[] = [
    { tool: "write", path: "/proj/**", action: "allow", id: "allow-proj" },
  ];
  const r = evaluateRules({ "tool-default": rules }, "write", writeInspection, {
    file_path: "/proj/src/app.ts",
  });
  assert.equal(r.action, "allow");
  assert.equal(r.rule?.tier, "tool-default");
});

test("deny always wins across tiers (project deny beats global allow)", () => {
  const deny: PermissionRule = { tool: "write", path: "/proj/**", action: "deny", id: "p-deny" };
  const allow: PermissionRule = { tool: "write", path: "/proj/**", action: "allow", id: "g-allow" };
  const r = evaluateRules(
    { project: [deny], global: [allow] },
    "write",
    writeInspection,
    {},
  );
  assert.equal(r.action, "deny");
  assert.equal(r.rule?.tier, "project");
});

test("session allow beats global ask", () => {
  const session: PermissionRule = { tool: "write", path: "/proj/**", action: "allow" };
  const global: PermissionRule = { tool: "write", path: "/proj/**", action: "ask" };
  const r = evaluateRules(
    { session: [session], global: [global] },
    "write",
    writeInspection,
    {},
  );
  assert.equal(r.action, "allow");
  assert.equal(r.rule?.tier, "session");
});

test("commandPrefix match for exec", () => {
  const rule: PermissionRule = { tool: "exec", commandPrefix: "git status", action: "allow" };
  const r = evaluateRules(
    { session: [rule] },
    "exec",
    { commandPrefix: "git status", category: "shell", dangerLevel: "med" },
    { cmd: "git status" },
  );
  assert.equal(r.action, "allow");
});

test("commandPrefix mismatch does not match", () => {
  const rule: PermissionRule = { tool: "exec", commandPrefix: "git status", action: "allow" };
  const r = evaluateRules(
    { session: [rule] },
    "exec",
    { commandPrefix: "rm -rf", category: "shell", dangerLevel: "high" },
    { cmd: "rm -rf /" },
  );
  assert.equal(r.action, "ask");
});

test("regex filter applies", () => {
  const rule: PermissionRule = { tool: "exec", regex: "\\brm\\s+-rf\\b", action: "deny" };
  const r = evaluateRules(
    { project: [rule] },
    "exec",
    { commandPrefix: "rm -rf", category: "shell", dangerLevel: "high" },
    { cmd: "rm -rf /tmp" },
  );
  assert.equal(r.action, "deny");
});

test("no rules → ask", () => {
  const r = evaluateRules({}, "write", writeInspection, {});
  assert.equal(r.action, "ask");
});

test("wildcard tool matches any tool", () => {
  const rule: PermissionRule = { tool: "*", path: "/proj/**", action: "allow" };
  const r = evaluateRules({ session: [rule] }, "write", writeInspection, {});
  assert.equal(r.action, "allow");
});

test("path glob matches any effective path", () => {
  const rule: PermissionRule = { tool: "write", path: "**/secret.env", action: "deny" };
  const r = evaluateRules(
    { global: [rule] },
    "write",
    { effectivePaths: ["/proj/src/secret.env"], category: "write", dangerLevel: "med" },
    {},
  );
  assert.equal(r.action, "deny");
});
