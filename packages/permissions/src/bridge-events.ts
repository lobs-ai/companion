/**
 * Bridge event types for the permissions system.
 *
 * Additive — intended to be merged into the main bridge-protocol by spec #1.
 * This file does NOT import from @companion/runtime to avoid coupling.
 */

import type {
  PermissionDecision,
  PermissionMode,
  PermissionRule,
  ToolInspection,
} from "./types.js";

/** Daemon → UI: a tool call is blocked awaiting approval. */
export interface PermissionAskEvent {
  type: "permission/ask";
  requestId: string;
  taskId: string;
  toolName: string;
  input: Record<string, unknown>;
  inspection: ToolInspection;
  mode: PermissionMode;
  reason: string;
}

/** UI → Daemon: user response to a permission ask. */
export interface PermissionRespondCommand {
  type: "permission/respond";
  requestId: string;
  /** 'once' allows just this call; 'session' adds a session rule; 'always' promotes to project config. */
  decision: "deny" | "once" | "session" | "always";
  /** Optional rule to persist when decision is 'session' or 'always'. */
  rule?: PermissionRule;
}

/** Daemon → UI: mode changed (configuration or explicit request). */
export interface PermissionModeChangedEvent {
  type: "permission/modeChanged";
  mode: PermissionMode;
  source: "user" | "config" | "task";
}

/** UI → Daemon: request a mode change. */
export interface PermissionSetModeCommand {
  type: "permission/setMode";
  mode: PermissionMode;
}

/** Daemon → UI: a denied or audited tool call (for the activity log). */
export interface PermissionAuditEvent {
  type: "permission/audit";
  taskId?: string;
  toolName: string;
  decision: PermissionDecision;
}

/** All permission-related bridge events (outbound). */
export type PermissionBridgeEvent =
  | PermissionAskEvent
  | PermissionModeChangedEvent
  | PermissionAuditEvent;

/** All permission-related bridge commands (inbound). */
export type PermissionBridgeCommand =
  | PermissionRespondCommand
  | PermissionSetModeCommand;
