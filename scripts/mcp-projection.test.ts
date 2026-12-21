import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  AGENT_PLUGINS_MCP_SCHEMA,
  DEFAULT_BOARD_MCP_SERVERS,
  formatCodexServerToml,
  writeHostMcpConfig,
} from "./mcp-projection.ts";

void test("projects glade-board stdio MCP config with per-host GLADE_ORIGIN_HOST", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ai-plugin-mcp-"));
  try {
    const agy = await writeHostMcpConfig("antigravity", dir, DEFAULT_BOARD_MCP_SERVERS);
    assert.equal(agy, "./mcp_config.json");
    const agyJson = JSON.parse(await readFile(join(dir, "mcp_config.json"), "utf8")) as unknown;
    assert.deepEqual(agyJson, {
      mcpServers: {
        "glade-board": {
          command: "glade-board",
          args: ["mcp"],
          env: { GLADE_ORIGIN_HOST: "antigravity" },
        },
      },
    });

    const codex = await writeHostMcpConfig("codex", dir, DEFAULT_BOARD_MCP_SERVERS);
    assert.equal(codex, "./.mcp.json");
    const codexJson = JSON.parse(await readFile(join(dir, ".mcp.json"), "utf8")) as unknown;
    assert.deepEqual(codexJson, {
      mcpServers: {
        "glade-board": {
          command: "glade-board",
          args: ["mcp"],
          env: { GLADE_ORIGIN_HOST: "codex" },
        },
      },
    });

    const claude = await writeHostMcpConfig("claude-code", dir, DEFAULT_BOARD_MCP_SERVERS);
    assert.equal(claude, "./.mcp.json");
    const claudeJson = JSON.parse(await readFile(join(dir, ".mcp.json"), "utf8")) as unknown;
    assert.deepEqual(claudeJson, {
      mcpServers: {
        "glade-board": {
          command: "glade-board",
          args: ["mcp"],
          env: { GLADE_ORIGIN_HOST: "claude-code" },
        },
      },
    });

    const vscode = await writeHostMcpConfig("vscode", dir, DEFAULT_BOARD_MCP_SERVERS);
    assert.equal(vscode, "./mcp.json");
    const vscodeMcp = JSON.parse(await readFile(join(dir, "mcp.json"), "utf8")) as unknown;
    assert.deepEqual(vscodeMcp, {
      $schema: AGENT_PLUGINS_MCP_SCHEMA,
      mcpServers: {
        "glade-board": {
          type: "stdio",
          command: "glade-board",
          args: ["mcp"],
          env: { GLADE_ORIGIN_HOST: "vscode" },
        },
      },
    });

    const disabled = await writeHostMcpConfig("vscode", dir, {});
    assert.equal(disabled, null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

void test("preserves explicit env overrides and stamps custom-named glade-board servers only", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ai-plugin-mcp-env-"));
  try {
    await writeHostMcpConfig("antigravity", dir, {
      "glade-board": {
        command: "glade-board",
        args: ["mcp"],
        env: { GLADE_ORIGIN_HOST: "workbench", CUSTOM_FLAG: "1" },
      },
      "custom-board": {
        command: "npx",
        args: ["-y", "@gladeai/glade-board", "mcp"],
        env: { BOARD_PROFILE: "work" },
      },
      other: {
        command: "other-mcp",
        args: ["serve"],
      },
    });

    const parsed = JSON.parse(await readFile(join(dir, "mcp_config.json"), "utf8")) as unknown;
    assert.deepEqual(parsed, {
      mcpServers: {
        "glade-board": {
          command: "glade-board",
          args: ["mcp"],
          env: { GLADE_ORIGIN_HOST: "workbench", CUSTOM_FLAG: "1" },
        },
        "custom-board": {
          command: "npx",
          args: ["-y", "@gladeai/glade-board", "mcp"],
          env: { GLADE_ORIGIN_HOST: "antigravity", BOARD_PROFILE: "work" },
        },
        other: {
          command: "other-mcp",
          args: ["serve"],
        },
      },
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

void test("supports declarative originEnv, HTTP servers, Antigravity tools, and Codex TOML", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ai-plugin-mcp-ext-"));
  try {
    await writeHostMcpConfig("antigravity", dir, {
      "my-tool": {
        command: "my-tool",
        args: ["mcp"],
        originEnv: "MY_TOOL_HOST",
        antigravity: { tools: { inspect: { eager: true } } },
      },
      "remote-docs": {
        type: "http",
        url: "https://docs.example.com/mcp",
      },
    });
    const agyJson = JSON.parse(
      await readFile(join(dir, "mcp_config.json"), "utf8"),
    ) as unknown;
    assert.deepEqual(agyJson, {
      mcpServers: {
        "my-tool": {
          command: "my-tool",
          args: ["mcp"],
          env: { MY_TOOL_HOST: "antigravity" },
          tools: { inspect: { eager: true } },
        },
        "remote-docs": {
          url: "https://docs.example.com/mcp",
        },
      },
    });

    const toml = formatCodexServerToml("my-tool", {
      command: "/usr/local/bin/my-tool",
      args: ["mcp"],
      env: { MY_TOOL_HOST: "codex" },
      codex: { startupTimeoutSec: 30, envVars: ["DEBUG"] },
    });
    assert.equal(
      toml,
      [
        "[mcp_servers.my-tool]",
        'command = "/usr/local/bin/my-tool"',
        'args = ["mcp"]',
        'env_vars = ["DEBUG"]',
        "startup_timeout_sec = 30",
        "",
        "[mcp_servers.my-tool.env]",
        'MY_TOOL_HOST = "codex"',
        "",
      ].join("\n"),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

void test("codex plugin .mcp.json honors codex.enabled=false and rejects unsupported TOML-only codex options", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ai-plugin-mcp-codex-opts-"));
  try {
    const disabledOnly = await writeHostMcpConfig("codex", dir, {
      disabled: {
        command: "my-tool",
        args: ["mcp"],
        codex: { enabled: false },
      },
    });
    assert.equal(disabledOnly, null);

    const mixed = await writeHostMcpConfig("codex", dir, {
      disabled: {
        command: "disabled-tool",
        codex: { enabled: false },
      },
      active: {
        command: "active-tool",
        args: ["mcp"],
        codex: { enabled: true },
      },
    });
    assert.equal(mixed, "./.mcp.json");
    assert.deepEqual(
      JSON.parse(await readFile(join(dir, ".mcp.json"), "utf8")),
      {
        mcpServers: {
          active: {
            command: "active-tool",
            args: ["mcp"],
          },
        },
      },
    );

    await assert.rejects(
      () =>
        writeHostMcpConfig("codex", dir, {
          unsupported: {
            command: "my-tool",
            codex: { envVars: ["REQUIRED_TOKEN"], startupTimeoutSec: 90 },
          },
        }),
      /Codex plugin \.mcp\.json does not support codex TOML options \(envVars, startupTimeoutSec\)/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
