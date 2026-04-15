/**
 * Rule engine — evaluate permission rules against a tool inspection.
 *
 * Precedence (first match wins within each tier):
 *   session → project → global → tool-default
 *
 * Deny-always-wins across tiers: if ANY tier matches deny, the result is deny,
 * even if a lower-precedence tier would allow.
 */

import picomatch from "picomatch";
import type {
  PermissionRule,
  RuleTier,
  RuleWithTier,
  ToolInspection,
} from "./types.js";

export interface RuleMatchResult {
  rule?: RuleWithTier;
  action: "allow" | "deny" | "ask";
  reason: string;
}

const TIER_ORDER: RuleTier[] = ["session", "project", "global", "tool-default"];

function pathMatches(rulePath: string, target: string): boolean {
  // picomatch with basename & dot so patterns like "src/**/*.ts" work.
  const isMatch = picomatch(rulePath, { dot: true, nocase: false });
  return isMatch(target);
}

function ruleMatches(
  rule: PermissionRule,
  toolName: string,
  inspection: ToolInspection,
  input: Record<string, unknown>,
): boolean {
  if (rule.tool !== "*" && rule.tool !== toolName) return false;

  if (rule.path) {
    const paths = inspection.effectivePaths ?? [];
    if (paths.length === 0) return false;
    // Rule matches if ANY effective path matches the glob.
    if (!paths.some((p) => pathMatches(rule.path!, p))) return false;
  }

  if (rule.commandPrefix) {
    const cmd = inspection.commandPrefix ?? "";
    if (!cmd.startsWith(rule.commandPrefix)) return false;
  }

  if (rule.regex) {
    const re = new RegExp(rule.regex);
    const serialized = JSON.stringify(input);
    if (!re.test(serialized)) return false;
  }

  // If none of path/commandPrefix/regex were specified and tool matched, accept.
  return true;
}

/**
 * Evaluate rules with the standard precedence + deny-always-wins.
 *
 * @param tiered  Map of rules per tier. Missing tiers are treated as empty.
 * @param toolName
 * @param inspection
 * @param input
 */
export function evaluateRules(
  tiered: Partial<Record<RuleTier, PermissionRule[]>>,
  toolName: string,
  inspection: ToolInspection,
  input: Record<string, unknown>,
): RuleMatchResult {
  // Scan all tiers for a deny — deny always wins.
  for (const tier of TIER_ORDER) {
    const rules = tiered[tier] ?? [];
    for (const r of rules) {
      if (r.action === "deny" && ruleMatches(r, toolName, inspection, input)) {
        return {
          rule: { ...r, tier },
          action: "deny",
          reason: `Denied by ${tier} rule${r.id ? ` '${r.id}'` : ""}.`,
        };
      }
    }
  }

  // No deny matched — find first matching allow/ask by tier precedence.
  for (const tier of TIER_ORDER) {
    const rules = tiered[tier] ?? [];
    for (const r of rules) {
      if (ruleMatches(r, toolName, inspection, input)) {
        return {
          rule: { ...r, tier },
          action: r.action,
          reason: `Matched ${tier} rule${r.id ? ` '${r.id}'` : ""} (${r.action}).`,
        };
      }
    }
  }

  return { action: "ask", reason: "No rule matched; defaulting to ask." };
}
