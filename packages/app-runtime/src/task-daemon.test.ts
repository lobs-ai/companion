import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadUserConfig, pickModel } from "./task-daemon.js";

type Keys = Parameters<typeof pickModel>[0];

const ANTHROPIC_KEY: Keys = {
  anthropic: { keys: [{ key: "sk-ant-test", label: "" }] },
} as unknown as Keys;
const OPENAI_KEY: Keys = {
  openai: { keys: [{ key: "sk-oai-test", label: "" }] },
} as unknown as Keys;
const NO_KEYS: Keys = {} as Keys;

describe("pickModel", () => {
  it("prefers user config provider/model when both set", () => {
    expect(pickModel(ANTHROPIC_KEY, { provider: "openai", model: "gpt-4o" })).toBe("openai/gpt-4o");
  });

  it("falls back to anthropic key when no config", () => {
    expect(pickModel(ANTHROPIC_KEY, {})).toBe("anthropic/claude-sonnet-4-20250514");
  });

  it("falls back to openai when only openai key exists", () => {
    expect(pickModel(OPENAI_KEY, {})).toBe("openai/gpt-4o");
  });

  it("returns a default when no keys or config are present", () => {
    expect(pickModel(NO_KEYS, {})).toBe("anthropic/claude-sonnet-4-20250514");
  });

  it("ignores partial user config (provider without model)", () => {
    // Expected: if model is missing we fall back to key-based defaults.
    expect(pickModel(ANTHROPIC_KEY, { provider: "openai" })).toBe("anthropic/claude-sonnet-4-20250514");
  });
});

describe("loadUserConfig", () => {
  it("returns empty object when file is absent", () => {
    expect(loadUserConfig("/definitely/not/a/real/path.json")).toEqual({});
  });

  it("parses a valid config file", () => {
    const dir = mkdtempSync(join(tmpdir(), "cfg-"));
    const p = join(dir, "config.json");
    writeFileSync(p, JSON.stringify({ provider: "anthropic", model: "x", temperature: 0.3 }));
    try {
      const cfg = loadUserConfig(p);
      expect(cfg).toEqual({ provider: "anthropic", model: "x", temperature: 0.3 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("returns empty object on malformed JSON (does not throw)", () => {
    const dir = mkdtempSync(join(tmpdir(), "cfg-"));
    const p = join(dir, "config.json");
    writeFileSync(p, "{ not valid json");
    try {
      expect(loadUserConfig(p)).toEqual({});
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
