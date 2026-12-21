import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  applyWorkstationSync,
  auditWorkstation,
  patchAntigravityJson,
  patchClaudeJson,
  patchCodexToml,
  patchVscodeJsonc,
  planWorkstationSync,
  resolveCommandPath,
  substituteTemplates,
  type MachineOverlay,
  type WorkstationCatalog,
} from "./mcp-sync.ts";

void test("substituteTemplates expands target and machine variables and fails on missing vars", () => {
  assert.equal(
    substituteTemplates("--agent=${target} --profile=${machine.edgeProfile}", {
      target: "antigravity",
      machineVars: { edgeProfile: "/tmp/edge" },
    }),
    "--agent=antigravity --profile=/tmp/edge",
  );

  // Runtime env references like ${env:TOKEN} pass through untouched.
  assert.equal(
    substituteTemplates("${env:PLAYWRIGHT_TOKEN}", {
      target: "vscode",
      machineVars: {},
    }),
    "${env:PLAYWRIGHT_TOKEN}",
  );

  assert.throws(
    () =>
      substituteTemplates("${machine.missingKey}", {
        target: "codex",
        machineVars: {},
      }),
    /Missing machine overlay variable "missingKey"/,
  );
});

void test("resolveCommandPath resolves POSIX and Windows launchers across binDirs and overrides", () => {
  const existing = new Set([
    "/home/user/.local/bin/locald",
    "C:\\Users\\dev\\AppData\\Local\\bin\\glade-board.cmd",
    "/custom/bin/kit",
  ]);
  const fileExists = (p: string): boolean => existing.has(p);

  const macOverlay: MachineOverlay = {
    schemaVersion: 1,
    binDirs: ["/home/user/.local/bin"],
    commands: { kit: "/custom/bin/kit" },
  };

  assert.deepEqual(
    resolveCommandPath("locald", macOverlay, {
      platform: "darwin",
      fileExists,
    }),
    {
      command: "/home/user/.local/bin/locald",
      resolvedFrom: "binDir",
      exists: true,
    },
  );
  assert.deepEqual(
    resolveCommandPath("kit", macOverlay, {
      platform: "darwin",
      fileExists,
    }),
    {
      command: "/custom/bin/kit",
      resolvedFrom: "override",
      exists: true,
    },
  );

  const winOverlay: MachineOverlay = {
    schemaVersion: 1,
    binDirs: ["C:\\Users\\dev\\AppData\\Local\\bin"],
  };
  assert.deepEqual(
    resolveCommandPath("glade-board", winOverlay, {
      platform: "win32",
      fileExists: (p) =>
        p.replaceAll("/", "\\") ===
        "C:\\Users\\dev\\AppData\\Local\\bin\\glade-board.cmd",
    }),
    {
      command: join("C:\\Users\\dev\\AppData\\Local\\bin", "glade-board.cmd"),
      resolvedFrom: "binDir",
      exists: true,
    },
  );
});

void test("non-destructive host patchers preserve unmanaged entries and remove dropped owned entries", () => {
  // Antigravity: preserves top-level browser and unmanaged servers.
  const agyCurrent = JSON.stringify(
    {
      browser: { browser_cdp_port: 9222 },
      mcpServers: {
        unmanaged: { command: "/opt/unmanaged" },
        "old-owned": { command: "/opt/old" },
      },
    },
    null,
    2,
  );
  const agyPatch = patchAntigravityJson(
    agyCurrent,
    {
      locald: {
        command: "/bin/locald",
        args: ["mcp"],
        antigravity: { tools: { status: { eager: true } } },
      },
    },
    ["old-owned"],
  );
  assert.equal(agyPatch.changed, true);
  assert.deepEqual(JSON.parse(agyPatch.nextText), {
    browser: { browser_cdp_port: 9222 },
    mcpServers: {
      unmanaged: { command: "/opt/unmanaged" },
      locald: {
        command: "/bin/locald",
        args: ["mcp"],
        tools: { status: { eager: true } },
      },
    },
  });

  // Claude Code: preserves non-MCP keys and unmanaged entries.
  const claudeCurrent = JSON.stringify(
    {
      numStartups: 42,
      mcpServers: {
        custom: { type: "stdio", command: "/opt/custom" },
      },
    },
    null,
    2,
  );
  const claudePatch = patchClaudeJson(
    claudeCurrent,
    { locald: { command: "/bin/locald", args: ["mcp"] } },
    [],
  );
  assert.equal(claudePatch.changed, true);
  assert.deepEqual(JSON.parse(claudePatch.nextText), {
    numStartups: 42,
    mcpServers: {
      custom: { type: "stdio", command: "/opt/custom" },
      locald: { type: "stdio", command: "/bin/locald", args: ["mcp"] },
    },
  });

  // VS Code JSONC: preserves comments, inputs, and unmanaged servers.
  const vscodeCurrent = [
    "{",
    "  // Keep this comment",
    '  "servers": {',
    '    "linear": {',
    '      "type": "http",',
    '      "url": "https://mcp.linear.app/mcp"',
    "    }",
    "  },",
    '  "inputs": []',
    "}",
    "",
  ].join("\n");
  const vscodePatch = patchVscodeJsonc(
    vscodeCurrent,
    { locald: { command: "/bin/locald", args: ["mcp"] } },
    [],
  );
  assert.equal(vscodePatch.changed, true);
  assert.match(vscodePatch.nextText, /Keep this comment/);
  assert.match(vscodePatch.nextText, /"linear"/);
  assert.match(vscodePatch.nextText, /"locald"/);

  // Codex TOML: preserves comments, unrelated tables, and unmanaged MCP servers.
  const codexCurrent = [
    "# Codex config",
    'model = "gpt-test"',
    "",
    "[mcp_servers.node_repl]",
    'command = "/Applications/ChatGPT.app/node_repl"',
    "args = []",
    "",
    "[mcp_servers.old-owned]",
    'command = "npx"',
    'args = ["-y", "stale"]',
    "",
    "[mcp_servers.old-owned.env]",
    'FOO = "bar"',
    "",
    "[[skills.config]]",
    'name = "browser:control-in-app-browser"',
    "enabled = false",
    "",
    "[apps.example]",
    'approval_mode = "approve"',
    "",
  ].join("\n");
  const codexPatch = patchCodexToml(
    codexCurrent,
    {
      locald: {
        command: "/bin/locald",
        args: ["mcp"],
        codex: { startupTimeoutSec: 30 },
      },
      "vscode-mcp": {
        command: "/bin/vscode-mcp-server",
        args: [],
        env: { VSCODE_MCP_DISABLED_TOOLS: "execute_command" },
      },
    },
    ["old-owned"],
  );
  assert.equal(codexPatch.changed, true);
  assert.match(codexPatch.nextText, /# Codex config/);
  assert.match(codexPatch.nextText, /\[mcp_servers\.node_repl\]/);
  assert.match(codexPatch.nextText, /\[\[skills\.config\]\]/);
  assert.match(codexPatch.nextText, /\[apps\.example\]/);
  assert.doesNotMatch(codexPatch.nextText, /old-owned/);
  assert.match(codexPatch.nextText, /\[mcp_servers\.locald\]/);
  assert.match(codexPatch.nextText, /startup_timeout_sec = 30/);
  assert.match(codexPatch.nextText, /\[mcp_servers\.vscode-mcp\.env\]/);

  // Re-applying identical desired servers is a no-op (idempotent).
  const codexIdempotent = patchCodexToml(
    codexPatch.nextText,
    {
      locald: {
        command: "/bin/locald",
        args: ["mcp"],
        codex: { startupTimeoutSec: 30 },
      },
      "vscode-mcp": {
        command: "/bin/vscode-mcp-server",
        args: [],
        env: { VSCODE_MCP_DISABLED_TOOLS: "execute_command" },
      },
    },
    ["locald", "vscode-mcp"],
  );
  assert.equal(codexIdempotent.changed, false);
});

void test("planWorkstationSync, applyWorkstationSync, and auditWorkstation work end to end", async () => {
  const root = await mkdtemp(join(tmpdir(), "ai-plugin-mcp-sync-"));
  try {
    const binDir = join(root, "bin");
    const agyPluginsDir = join(root, "agy-plugins", "wycats");
    await mkdir(binDir, { recursive: true });
    await mkdir(agyPluginsDir, { recursive: true });
    await writeFile(join(binDir, "locald"), "#!/bin/sh\n", "utf8");
    await writeFile(
      join(agyPluginsDir, "mcp_config.json"),
      JSON.stringify({
        mcpServers: {
          "glade-board": { command: "npx", args: ["-y", "@gladeai/glade-board", "mcp"] },
          locald: { command: "/old/locald", args: ["mcp"] },
        },
      }),
      "utf8",
    );

    const agyPath = join(root, "mcp_config.json");
    const claudePath = join(root, ".claude.json");
    const codexPath = join(root, "config.toml");
    const vscodePath = join(root, "vscode-mcp.json");
    const statePath = join(root, "managed-state.json");

    const catalog: WorkstationCatalog = {
      schemaVersion: 1,
      servers: {
        locald: {
          command: "locald",
          args: ["mcp"],
          targets: ["antigravity", "claude-code", "codex", "vscode"],
        },
        kit: {
          command: "kit",
          args: ["mcp", "--agent", "${target}"],
          env: { KIT_API_TOKEN: "literal-secret-value" },
          targets: ["antigravity"],
        },
      },
      expectedHostOwned: {
        antigravity: ["linear"],
      },
    };

    const machine: MachineOverlay = {
      schemaVersion: 1,
      binDirs: [binDir],
      hosts: {
        antigravity: { configPath: agyPath, pluginRoots: [join(root, "agy-plugins")] },
        "claude-code": { configPath: claudePath, pluginRoots: [] },
        codex: { configPath: codexPath, pluginRoots: [] },
        vscode: { configPath: vscodePath, pluginRoots: [] },
      },
    };

    const plans = await planWorkstationSync(catalog, machine, {
      schemaVersion: 1,
      hosts: {},
    });
    assert.equal(plans.every((p) => p.patch.changed), true);

    const nextState = await applyWorkstationSync(plans, statePath);
    assert.deepEqual(nextState.hosts.antigravity, ["kit", "locald"]);

    const secondPlans = await planWorkstationSync(catalog, machine, nextState);
    assert.equal(secondPlans.every((p) => !p.patch.changed), true);

    const agyWritten = JSON.parse(await readFile(agyPath, "utf8")) as {
      mcpServers: { locald: { command: string }; kit: { args: string[] } };
    };
    assert.equal(agyWritten.mcpServers.locald.command, join(binDir, "locald"));
    assert.deepEqual(agyWritten.mcpServers.kit.args, ["mcp", "--agent", "antigravity"]);

    const findings = await auditWorkstation(catalog, machine);
    const codes = new Set(findings.map((f) => f.code));
    assert.equal(codes.has("missing_launcher"), true); // kit not in binDir
    assert.equal(codes.has("literal_secret"), true); // KIT_API_TOKEN literal
    assert.equal(codes.has("npx_launch"), true); // plugin glade-board via npx
    assert.equal(codes.has("plugin_user_collision"), true); // locald in both user & plugin
    assert.equal(codes.has("missing_expected_host_server"), true); // linear missing
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
