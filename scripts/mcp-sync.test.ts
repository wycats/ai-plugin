import assert from "node:assert/strict";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  applyWorkstationSync,
  auditWorkstation,
  loadMachineOverlay,
  loadWorkstationCatalog,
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
      fileExists,
    }),
    {
      command: "C:\\Users\\dev\\AppData\\Local\\bin\\glade-board.cmd",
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
    assert.deepEqual(nextState.hosts.antigravity, {
      configPath: agyPath,
      servers: ["kit", "locald"],
    });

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

void test("patchCodexToml recognizes literal-quoted server names without duplicating tables", () => {
  const codexCurrent = [
    'model = "gpt-test"',
    "",
    "[mcp_servers.'locald']",
    'command = "/old/locald"',
    'args = ["mcp"]',
    "",
    "[mcp_servers.'locald'.env]",
    'OLD_VAR = "1"',
    "",
    "[mcp_servers.'keep-me']",
    'command = "/opt/keep"',
    "args = []",
    "",
  ].join("\n");

  const patch = patchCodexToml(
    codexCurrent,
    {
      locald: {
        command: "/bin/locald",
        args: ["mcp"],
      },
    },
    ["locald"],
  );

  assert.equal(patch.changed, true);
  assert.deepEqual(patch.actions, [{ server: "locald", action: "update" }]);
  assert.doesNotMatch(patch.nextText, /\[mcp_servers\.'locald'/);
  assert.equal(
    (patch.nextText.match(/\[mcp_servers\.locald\]/g) ?? []).length,
    1,
  );
  assert.match(patch.nextText, /\[mcp_servers\.'keep-me'\]/);
});

void test("patchCodexToml ignores table-like headers inside multiline strings", () => {
  const codexCurrent = [
    'model = "gpt-test"',
    'developer_instructions = """',
    "Example MCP config:",
    "[mcp_servers.locald]",
    'command = "example"',
    '"""',
    'approval_policy = "on-request"',
    "",
    "literal_note = '''",
    "[mcp_servers.locald]",
    "'''",
    "",
    "[apps.example]",
    'approval_mode = "approve"',
    "",
  ].join("\n");

  const patch = patchCodexToml(
    codexCurrent,
    {
      locald: {
        command: "/bin/locald",
        args: ["mcp"],
      },
    },
    [],
  );

  assert.equal(patch.changed, true);
  assert.deepEqual(patch.actions, [{ server: "locald", action: "add" }]);
  assert.match(
    patch.nextText,
    /developer_instructions = """\nExample MCP config:\n\[mcp_servers\.locald\]\ncommand = "example"\n"""\napproval_policy = "on-request"/,
  );
  assert.match(
    patch.nextText,
    /literal_note = '''\n\[mcp_servers\.locald\]\n'''/,
  );
  assert.match(
    patch.nextText,
    /\[apps\.example\]\napproval_mode = "approve"\n\n\[mcp_servers\.locald\]\ncommand = "\/bin\/locald"/,
  );
});

void test("loadWorkstationCatalog and loadMachineOverlay reject JSONC syntax errors and allow missing machine overlay", async () => {
  const root = await mkdtemp(join(tmpdir(), "ai-plugin-mcp-sync-load-"));
  try {
    const truncatedCatalog = join(root, "truncated-workstation.json");
    await writeFile(
      truncatedCatalog,
      '{"schemaVersion":1,"servers":{',
      "utf8",
    );
    await assert.rejects(
      () => loadWorkstationCatalog(truncatedCatalog),
      /Invalid JSONC syntax in workstation catalog/,
    );

    const missingMachine = join(root, "missing-machine.json");
    assert.deepEqual(await loadMachineOverlay(missingMachine), {
      schemaVersion: 1,
    });

    const malformedMachine = join(root, "malformed-machine.json");
    await writeFile(
      malformedMachine,
      '{"schemaVersion":1,"binDirs":[',
      "utf8",
    );
    await assert.rejects(
      () => loadMachineOverlay(malformedMachine),
      /Invalid JSONC syntax in machine overlay/,
    );

    assert.throws(
      () => patchVscodeJsonc('{"servers":{', {}, []),
      /Invalid JSONC syntax in VS Code mcp\.json/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

void test("ownership state is scoped to destination configPath when configPath changes", async () => {
  const root = await mkdtemp(join(tmpdir(), "ai-plugin-mcp-sync-scope-"));
  try {
    const firstConfig = join(root, "first-codex.toml");
    const secondConfig = join(root, "second-codex.toml");
    const statePath = join(root, "managed-state.json");

    await writeFile(
      secondConfig,
      [
        "[mcp_servers.locald]",
        'command = "/opt/independent-locald"',
        'args = ["mcp"]',
        "",
      ].join("\n"),
      "utf8",
    );

    const initialCatalog: WorkstationCatalog = {
      schemaVersion: 1,
      servers: {
        locald: {
          command: "/bin/locald",
          args: ["mcp"],
          targets: ["codex"],
        },
      },
    };
    const firstMachine: MachineOverlay = {
      schemaVersion: 1,
      hosts: {
        antigravity: { enabled: false },
        "claude-code": { enabled: false },
        vscode: { enabled: false },
        codex: { configPath: firstConfig },
      },
    };

    const firstPlans = await planWorkstationSync(initialCatalog, firstMachine, {
      schemaVersion: 1,
      hosts: {},
    });
    const savedState = await applyWorkstationSync(firstPlans, statePath);

    // Switch Codex to secondConfig and remove locald from the catalog:
    // the independently maintained locald in secondConfig must NOT be pruned.
    const emptyCatalog: WorkstationCatalog = {
      schemaVersion: 1,
      servers: {},
    };
    const secondMachine: MachineOverlay = {
      schemaVersion: 1,
      hosts: {
        antigravity: { enabled: false },
        "claude-code": { enabled: false },
        vscode: { enabled: false },
        codex: { configPath: secondConfig },
      },
    };

    const secondPlans = await planWorkstationSync(
      emptyCatalog,
      secondMachine,
      savedState,
    );
    const codexPlan = secondPlans.find((p) => p.target === "codex");
    assert.ok(codexPlan);
    assert.equal(codexPlan.patch.changed, false);
    assert.deepEqual(codexPlan.patch.actions, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

void test("applyWorkstationSync retains ownership records for earlier hosts when a later host write fails", async () => {
  const root = await mkdtemp(join(tmpdir(), "ai-plugin-mcp-sync-partial-"));
  try {
    const agyPath = join(root, "mcp_config.json");
    const blockingPath = join(root, "not-a-directory");
    const impossibleClaudePath = join(blockingPath, "nested", ".claude.json");
    const statePath = join(root, "managed-state.json");

    const catalog: WorkstationCatalog = {
      schemaVersion: 1,
      servers: {
        locald: {
          command: "/bin/locald",
          args: ["mcp"],
          targets: ["antigravity", "claude-code"],
        },
      },
    };
    const machine: MachineOverlay = {
      schemaVersion: 1,
      hosts: {
        antigravity: { configPath: agyPath },
        "claude-code": { configPath: impossibleClaudePath },
        codex: { enabled: false },
        vscode: { enabled: false },
      },
    };

    const plans = await planWorkstationSync(catalog, machine, {
      schemaVersion: 1,
      hosts: {},
    });
    // Place a regular file where the second host's parent directory must be created
    // so the first host writes cleanly and the second host fails during apply.
    await writeFile(blockingPath, "block", "utf8");
    await assert.rejects(() => applyWorkstationSync(plans, statePath));

    const persistedState = JSON.parse(await readFile(statePath, "utf8")) as {
      hosts: Record<string, { configPath: string; servers: string[] }>;
    };
    assert.deepEqual(persistedState.hosts.antigravity, {
      configPath: agyPath,
      servers: ["locald"],
    });
    assert.equal(persistedState.hosts["claude-code"], undefined);

    // Removing locald later must still prune it from antigravity.
    const emptyCatalog: WorkstationCatalog = {
      schemaVersion: 1,
      servers: {},
    };
    const prunePlans = await planWorkstationSync(
      emptyCatalog,
      {
        schemaVersion: 1,
        hosts: {
          antigravity: { configPath: agyPath },
          "claude-code": { enabled: false },
          codex: { enabled: false },
          vscode: { enabled: false },
        },
      },
      { schemaVersion: 1, hosts: persistedState.hosts },
    );
    const agyPrunePlan = prunePlans.find((p) => p.target === "antigravity");
    assert.ok(agyPrunePlan);
    assert.equal(agyPrunePlan.patch.changed, true);
    assert.deepEqual(agyPrunePlan.patch.actions, [
      { server: "locald", action: "remove" },
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

void test(
  "applyWorkstationSync preserves restrictive file permissions on POSIX and uses 0600 for new files",
  { skip: process.platform === "win32" },
  async () => {
    const root = await mkdtemp(join(tmpdir(), "ai-plugin-mcp-sync-perms-"));
    try {
      const existingPath = join(root, "existing-mcp_config.json");
      const createdPath = join(root, "new-claude.json");
      const statePath = join(root, "managed-state.json");

      await writeFile(
        existingPath,
        JSON.stringify({ mcpServers: {} }, null, 2) + "\n",
        { encoding: "utf8", mode: 0o600 },
      );
      await chmod(existingPath, 0o600);

      const catalog: WorkstationCatalog = {
        schemaVersion: 1,
        servers: {
          locald: {
            command: "/bin/locald",
            args: ["mcp"],
            targets: ["antigravity", "claude-code"],
          },
        },
      };
      const machine: MachineOverlay = {
        schemaVersion: 1,
        hosts: {
          antigravity: { configPath: existingPath },
          "claude-code": { configPath: createdPath },
          codex: { enabled: false },
          vscode: { enabled: false },
        },
      };

      const plans = await planWorkstationSync(catalog, machine, {
        schemaVersion: 1,
        hosts: {},
      });
      await applyWorkstationSync(plans, statePath);

      const existingStat = await stat(existingPath);
      const createdStat = await stat(createdPath);
      const stateStat = await stat(statePath);
      assert.equal(existingStat.mode & 0o777, 0o600);
      assert.equal(createdStat.mode & 0o777, 0o600);
      assert.equal(stateStat.mode & 0o777, 0o600);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

void test("patchCodexToml rejects inline or dotted-key mcp_servers definitions that would duplicate tables", () => {
  assert.throws(
    () =>
      patchCodexToml(
        ['[mcp_servers]', 'locald = { command = "/old/locald" }', ""].join("\n"),
        { locald: { command: "/bin/locald", args: ["mcp"] } },
        [],
      ),
    /defines MCP server "locald" using inline or dotted-key syntax/,
  );

  assert.throws(
    () =>
      patchCodexToml(
        ['mcp_servers.locald.command = "/old/locald"', ""].join("\n"),
        { locald: { command: "/bin/locald", args: ["mcp"] } },
        [],
      ),
    /defines MCP server "locald" using inline or dotted-key syntax/,
  );

  assert.throws(
    () =>
      patchCodexToml(
        ['mcp_servers = { locald = { command = "/old/locald" } }', ""].join(
          "\n",
        ),
        { locald: { command: "/bin/locald", args: ["mcp"] } },
        [],
      ),
    /defines "mcp_servers" as an inline table/,
  );
});

void test(
  "applyWorkstationSync preserves symlinks by atomically replacing the symlink target",
  { skip: process.platform === "win32" },
  async () => {
    const root = await mkdtemp(join(tmpdir(), "ai-plugin-mcp-sync-symlink-"));
    try {
      const dotfilesDir = join(root, "dotfiles");
      await mkdir(dotfilesDir, { recursive: true });
      const targetPath = join(dotfilesDir, "mcp_config.json");
      const symlinkPath = join(root, "mcp_config.json");
      const statePath = join(root, "managed-state.json");

      await writeFile(
        targetPath,
        JSON.stringify({ mcpServers: {} }, null, 2) + "\n",
        { encoding: "utf8", mode: 0o600 },
      );
      await chmod(targetPath, 0o600);
      await symlink(targetPath, symlinkPath);

      const catalog: WorkstationCatalog = {
        schemaVersion: 1,
        servers: {
          locald: {
            command: "/bin/locald",
            args: ["mcp"],
            targets: ["antigravity"],
          },
        },
      };
      const machine: MachineOverlay = {
        schemaVersion: 1,
        hosts: {
          antigravity: { configPath: symlinkPath },
          "claude-code": { enabled: false },
          codex: { enabled: false },
          vscode: { enabled: false },
        },
      };

      const plans = await planWorkstationSync(catalog, machine, {
        schemaVersion: 1,
        hosts: {},
      });
      await applyWorkstationSync(plans, statePath);

      const linkInfo = await lstat(symlinkPath);
      assert.equal(linkInfo.isSymbolicLink(), true);

      const targetContent = JSON.parse(
        await readFile(targetPath, "utf8"),
      ) as { mcpServers: { locald?: { command: string } } };
      assert.equal(targetContent.mcpServers.locald?.command, "/bin/locald");

      const targetStat = await stat(targetPath);
      assert.equal(targetStat.mode & 0o777, 0o600);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);
