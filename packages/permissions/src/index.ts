/**
 * @agentic/permissions — permissions & approvals engine.
 *
 * Exposes `PermissionChecker` for task runtimes to inject, per-tool policy
 * descriptors for each built-in tool, a rule engine, config loader, and an
 * append-only audit logger.
 */

export type {
  PermissionMode,
  ToolCategory,
  DangerLevel,
  ToolInspection,
  ToolPolicy,
  PermissionRule,
  RuleTier,
  RuleWithTier,
  PermissionsConfig,
  PermissionDecision,
  CheckContext,
  AuditEntry,
} from "./types.js";

export { evaluateRules } from "./rules.js";
export type { RuleMatchResult } from "./rules.js";

export {
  GLOBAL_CONFIG_PATH,
  getProjectConfigPath,
  loadConfigFile,
  loadGlobalConfig,
  loadProjectConfig,
  appendProjectRule,
  watchPermissionsConfigs,
} from "./config.js";
export type { WatchHandle } from "./config.js";

export {
  AuditLogger,
  DEFAULT_AUDIT_PATH,
  DEFAULT_MAX_BYTES,
  DEFAULT_KEEP,
  redactString,
  redactValue,
  rotate,
} from "./audit.js";
export type { AuditOptions } from "./audit.js";

export { PermissionChecker } from "./checker.js";
export type { PermissionCheckerOptions } from "./checker.js";

export type {
  PermissionAskEvent,
  PermissionRespondCommand,
  PermissionModeChangedEvent,
  PermissionSetModeCommand,
  PermissionAuditEvent,
  PermissionBridgeEvent,
  PermissionBridgeCommand,
} from "./bridge-events.js";
