/**
 * PermissionChecker — the main entry point for evaluating a tool call against
 * the current mode, rules, and session state.
 *
 * This class is intentionally standalone so that the task-engine can inject it
 * without cyclic deps. See README for integration notes.
 */

import type {
  CheckContext,
  PermissionDecision,
  PermissionMode,
  PermissionRule,
  RuleTier,
  ToolInspection,
  ToolPolicy,
} from "./types.js";
import { evaluateRules } from "./rules.js";
import {
  loadGlobalConfig,
  loadProjectConfig,
  appendProjectRule,
  watchPermissionsConfigs,
  type WatchHandle,
} from "./config.js";
import { AuditLogger } from "./audit.js";

export interface PermissionCheckerOptions {
  projectRoot?: string;
  /** Tool policies, keyed by tool name. */
  policies: Record<string, ToolPolicy>;
  /** Initial mode. Defaults to "default". */
  mode?: PermissionMode;
  /** Tool-default rules (lowest precedence). */
  toolDefaults?: PermissionRule[];
  audit?: AuditLogger;
  /** Disable fs.watch hot-reload (tests). */
  disableWatch?: boolean;
}

export class PermissionChecker {
  private mode: PermissionMode;
  private readonly projectRoot?: string;
  private readonly policies: Record<string, ToolPolicy>;
  private readonly toolDefaults: PermissionRule[];
  private readonly audit?: AuditLogger;

  private sessionRules: PermissionRule[] = [];
  private projectRules: PermissionRule[] = [];
  private globalRules: PermissionRule[] = [];
  private watcher?: WatchHandle;

  constructor(opts: PermissionCheckerOptions) {
    this.projectRoot = opts.projectRoot;
    this.policies = opts.policies;
    this.mode = opts.mode ?? "default";
    this.toolDefaults = opts.toolDefaults ?? [];
    this.audit = opts.audit;
    this.reload();
    if (!opts.disableWatch) {
      this.watcher = watchPermissionsConfigs(this.projectRoot, () =>
        this.reload(),
      );
    }
  }

  setMode(mode: PermissionMode): void {
    this.mode = mode;
  }

  getMode(): PermissionMode {
    return this.mode;
  }

  /** Reload global + project rules from disk. */
  reload(): void {
    const g = loadGlobalConfig();
    const p = this.projectRoot ? loadProjectConfig(this.projectRoot) : null;
    this.globalRules = g?.rules ?? [];
    this.projectRules = p?.rules ?? [];
    // Allow project/global mode override only if no explicit caller override has occurred.
    // We intentionally keep the constructor/set mode as authoritative; config-provided
    // mode is available via getConfigMode() for UI wiring.
  }

  /** Retrieve the mode declared in project config (for UI display). */
  getConfigMode(): PermissionMode | undefined {
    if (!this.projectRoot) return undefined;
    const p = loadProjectConfig(this.projectRoot);
    return p?.mode;
  }

  /** Add a session-scoped rule (in-memory only). */
  addSessionRule(rule: PermissionRule): void {
    this.sessionRules.push(rule);
  }

  /** Promote a session grant to the project config, writing to disk. */
  promoteSessionRule(rule: PermissionRule): void {
    if (!this.projectRoot) {
      throw new Error("Cannot promote session rule: no projectRoot set.");
    }
    appendProjectRule(this.projectRoot, rule);
    this.projectRules.push(rule);
  }

  close(): void {
    this.watcher?.close();
  }

  /** Inspect a tool call without evaluating rules. */
  inspect(
    toolName: string,
    input: Record<string, unknown>,
    cwd: string,
  ): ToolInspection {
    const policy = this.policies[toolName];
    if (!policy) {
      return { category: "meta", dangerLevel: "low" };
    }
    return policy.inspect(input, cwd);
  }

  /**
   * The main decision function. Given a tool call, returns allow/deny/ask.
   */
  check(ctx: CheckContext): PermissionDecision {
    const mode = ctx.mode ?? this.mode;
    const inspection = this.inspect(ctx.toolName, ctx.input, ctx.cwd);

    // Mode-level short circuits.
    if (mode === "bypassPermissions") {
      const dec: PermissionDecision = {
        outcome: "allow",
        reason: "bypassPermissions mode.",
        inspection,
        mode,
      };
      this.auditDecision(ctx, dec);
      return dec;
    }

    if (mode === "plan") {
      // Plan mode: only read/meta allowed.
      if (inspection.category === "read" || inspection.category === "meta") {
        const dec: PermissionDecision = {
          outcome: "allow",
          reason: "plan mode allows read-only tools.",
          inspection,
          mode,
        };
        this.auditDecision(ctx, dec);
        return dec;
      }
      const dec: PermissionDecision = {
        outcome: "deny",
        reason: `plan mode blocks ${inspection.category} tools.`,
        inspection,
        mode,
      };
      this.auditDecision(ctx, dec);
      return dec;
    }

    // Evaluate rules (session → project → global → tool-default).
    const tiered: Partial<Record<RuleTier, PermissionRule[]>> = {
      session: this.sessionRules,
      project: this.projectRules,
      global: this.globalRules,
      "tool-default": this.toolDefaults,
    };
    const evalResult = evaluateRules(tiered, ctx.toolName, inspection, ctx.input);

    let outcome: "allow" | "deny" | "ask" = evalResult.action;
    let reason = evalResult.reason;

    // acceptEdits: auto-allow write/read/meta when no explicit deny.
    if (mode === "acceptEdits" && outcome === "ask") {
      if (
        inspection.category === "write" ||
        inspection.category === "read" ||
        inspection.category === "meta"
      ) {
        outcome = "allow";
        reason = "acceptEdits mode auto-allows write/read.";
      }
    }

    // Default mode: low-danger reads pass through silently.
    if (
      mode === "default" &&
      outcome === "ask" &&
      inspection.category === "read" &&
      inspection.dangerLevel === "low"
    ) {
      outcome = "allow";
      reason = "default mode auto-allows low-risk reads.";
    }

    const dec: PermissionDecision = {
      outcome,
      reason,
      matchedRule: evalResult.rule,
      inspection,
      mode,
    };
    this.auditDecision(ctx, dec);
    return dec;
  }

  private auditDecision(ctx: CheckContext, dec: PermissionDecision): void {
    if (!this.audit) return;
    this.audit.log({
      ts: new Date().toISOString(),
      tool: ctx.toolName,
      decision: dec.outcome,
      mode: dec.mode,
      reason: dec.reason,
      input: ctx.input,
      inspection: dec.inspection,
      matchedRule: dec.matchedRule,
    });
  }
}
