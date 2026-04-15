/**
 * Core types for the permissions & approvals system.
 */

export type PermissionMode =
  | "default"
  | "acceptEdits"
  | "plan"
  | "bypassPermissions";

export type ToolCategory =
  | "read"
  | "write"
  | "shell"
  | "network"
  | "delete"
  | "meta";

export type DangerLevel = "low" | "med" | "high";

/** Result of `ToolPolicy.inspect()` — minimal metadata used by the checker. */
export interface ToolInspection {
  /** Filesystem paths (absolute, project-relative after resolution) the call will touch. */
  effectivePaths?: string[];
  /** For shell commands — the normalised leading command (e.g. "git status"). */
  commandPrefix?: string;
  category: ToolCategory;
  dangerLevel: DangerLevel;
}

/** A per-tool policy descriptor. Exposed from each tool module alongside its executor. */
export interface ToolPolicy {
  name: string;
  inspect: (input: Record<string, unknown>, cwd: string) => ToolInspection;
}

/** A single permission rule. */
export interface PermissionRule {
  /** Stable id for logging. */
  id?: string;
  /** Tool name (e.g. "exec", "write"); "*" for any. */
  tool: string;
  /** Path glob (picomatch syntax). For path tools. */
  path?: string;
  /** Command prefix (for exec). */
  commandPrefix?: string;
  /** Regex source applied to stringified input (optional). */
  regex?: string;
  action: "allow" | "deny" | "ask";
}

export type RuleTier = "session" | "project" | "global" | "tool-default";

export interface RuleWithTier extends PermissionRule {
  tier: RuleTier;
}

/** Permissions config file shape. */
export interface PermissionsConfig {
  mode?: PermissionMode;
  rules?: PermissionRule[];
}

/** Outcome of a permission check. */
export interface PermissionDecision {
  outcome: "allow" | "deny" | "ask";
  reason: string;
  matchedRule?: RuleWithTier;
  inspection: ToolInspection;
  mode: PermissionMode;
}

export interface CheckContext {
  toolName: string;
  input: Record<string, unknown>;
  cwd: string;
  projectRoot?: string;
  /** Optional override of mode (session-scoped). */
  mode?: PermissionMode;
}

export interface AuditEntry {
  ts: string;
  taskId?: string;
  tool: string;
  decision: "allow" | "deny" | "ask" | "granted" | "denied-by-user";
  mode: PermissionMode;
  reason: string;
  input: Record<string, unknown>;
  inspection: ToolInspection;
  matchedRule?: RuleWithTier;
}
