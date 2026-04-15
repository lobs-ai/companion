/**
 * Configuration loader for permissions.
 *
 * Loads:
 *   - Global:  ~/.lobs-companion/permissions.json
 *   - Project: <projectRoot>/.lobs-companion/permissions.json
 *
 * Supports hot-reload via `watchPermissionsConfigs(...)`.
 */

import { existsSync, readFileSync, watch, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { PermissionRule, PermissionsConfig } from "./types.js";

export const GLOBAL_CONFIG_PATH = join(
  homedir(),
  ".lobs-companion",
  "permissions.json",
);

export function getProjectConfigPath(projectRoot: string): string {
  return join(projectRoot, ".lobs-companion", "permissions.json");
}

export function loadConfigFile(path: string): PermissionsConfig | null {
  if (!existsSync(path)) return null;
  try {
    const raw = readFileSync(path, "utf-8");
    const parsed = JSON.parse(raw) as PermissionsConfig;
    return parsed ?? null;
  } catch {
    return null;
  }
}

export function loadGlobalConfig(): PermissionsConfig | null {
  return loadConfigFile(GLOBAL_CONFIG_PATH);
}

export function loadProjectConfig(
  projectRoot: string,
): PermissionsConfig | null {
  return loadConfigFile(getProjectConfigPath(projectRoot));
}

/**
 * Append a rule to the project config (used for session grant promotion).
 * Creates the file if it doesn't exist.
 */
export function appendProjectRule(
  projectRoot: string,
  rule: PermissionRule,
): void {
  const path = getProjectConfigPath(projectRoot);
  mkdirSync(dirname(path), { recursive: true });
  const existing = loadConfigFile(path) ?? {};
  const rules = existing.rules ?? [];
  rules.push(rule);
  const next: PermissionsConfig = { ...existing, rules };
  writeFileSync(path, JSON.stringify(next, null, 2) + "\n", "utf-8");
}

export interface WatchHandle {
  close: () => void;
}

/**
 * Watch both config files for changes. Callback fires on any change.
 * Safe if the files don't exist yet — will watch the parent directory.
 */
export function watchPermissionsConfigs(
  projectRoot: string | undefined,
  onChange: () => void,
): WatchHandle {
  const watchers: Array<{ close(): void }> = [];
  const paths = [GLOBAL_CONFIG_PATH];
  if (projectRoot) paths.push(getProjectConfigPath(projectRoot));

  for (const p of paths) {
    const dir = dirname(p);
    if (!existsSync(dir)) continue;
    try {
      const w = watch(dir, { persistent: false }, (_event, filename) => {
        if (!filename) return;
        if (resolve(dir, filename.toString()) === p) onChange();
      });
      watchers.push(w);
    } catch {
      // ignore — platform may not support watching
    }
  }

  return {
    close: () => {
      for (const w of watchers) {
        try {
          w.close();
        } catch {
          // ignore
        }
      }
    },
  };
}
