import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  expandPlaceholders,
  expandServerConfig,
  namespacedToolName,
  parseNamespacedToolName,
  sanitizeNamePart,
  loadMcpConfig,
} from "../config.js";

test("sanitizeNamePart lowercases and normalises", () => {
  assert.equal(sanitizeNamePart("GitHub"), "github");
  assert.equal(sanitizeNamePart("my-server.2"), "my_server_2");
  assert.equal(sanitizeNamePart("  __abc__  "), "abc");
});

test("namespacedToolName / parseNamespacedToolName round trip", () => {
  const name = namespacedToolName("GitHub", "list-issues");
  assert.equal(name, "mcp__github__list_issues");
  const parsed = parseNamespacedToolName(name);
  assert.deepEqual(parsed, { server: "github", tool: "list_issues" });
  assert.equal(parseNamespacedToolName("read"), null);
});

test("expandPlaceholders resolves env vars", () => {
  const out = expandPlaceholders("Bearer ${env:MY_TOK}", { env: { MY_TOK: "s3cret" } });
  assert.equal(out, "Bearer s3cret");
});

test("expandPlaceholders returns null on missing env", () => {
  const missing: Array<[string, string]> = [];
  const out = expandPlaceholders("${env:NOPE}", {
    env: {},
    onMissing: (kind, key) => missing.push([kind, key]),
  });
  assert.equal(out, null);
  assert.deepEqual(missing, [["env", "NOPE"]]);
});

test("expandPlaceholders reads secrets file", () => {
  const dir = mkdtempSync(join(tmpdir(), "mcp-secrets-"));
  writeFileSync(join(dir, "token"), "shh\n");
  const out = expandPlaceholders("${secret:token}", { secretsDir: dir });
  assert.equal(out, "shh");
});

test("expandServerConfig walks nested values", () => {
  const expanded = expandServerConfig(
    {
      transport: "stdio",
      command: "npx",
      args: ["--token", "${env:FOO}"],
      env: { X: "literal" },
    },
    { env: { FOO: "bar" } },
  );
  assert.deepEqual(expanded?.args, ["--token", "bar"]);
});

test("loadMcpConfig skips servers with unresolved placeholders", () => {
  const dir = mkdtempSync(join(tmpdir(), "mcp-config-"));
  mkdirSync(join(dir, "secrets"));
  writeFileSync(join(dir, "secrets", "ok"), "v");
  writeFileSync(
    join(dir, "mcp.json"),
    JSON.stringify({
      servers: {
        good: {
          transport: "stdio",
          command: "echo",
          args: ["${secret:ok}"],
        },
        bad: {
          transport: "stdio",
          command: "echo",
          args: ["${env:DEFINITELY_NOT_SET_XYZ}"],
        },
        off: {
          transport: "stdio",
          command: "echo",
          enabled: false,
        },
      },
    }),
  );
  const loaded = loadMcpConfig({ configDir: dir });
  assert.ok(loaded.servers.good);
  assert.equal(loaded.servers.bad, undefined);
  assert.equal(loaded.servers.off, undefined);
  assert.ok(loaded.warnings.some((w) => w.includes("bad")));
});
