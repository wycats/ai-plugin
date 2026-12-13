import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  AGENT_PLUGINS_MCP_SCHEMA,
  DEFAULT_BOARD_MCP_SERVERS,
  writeHostMcpConfig,
} from "./mcp-projection.ts";

void test("projects glade-board stdio MCP config to host-native filenames and formats", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ai-plugin-mcp-"));
  try {
    const agy = await writeHostMcpConfig("antigravity", dir, DEFAULT_BOARD_MCP_SERVERS);
    assert.equal(agy, "./mcp_config.json");
    const agyJson = JSON.parse(await readFile(join(dir, "mcp_config.json"), "utf8")) as unknown;
    assert.deepEqual(agyJson, {
      mcpServers: {
        "glade-board": { command: "npx", args: ["-y", "@gladeai/agent-plugins-board", "mcp"] },
      },
    });

    const codex = await writeHostMcpConfig("codex", dir, DEFAULT_BOARD_MCP_SERVERS);
    assert.equal(codex, "./.mcp.json");
    const dotMcp = JSON.parse(await readFile(join(dir, ".mcp.json"), "utf8")) as unknown;
    assert.deepEqual(dotMcp, agyJson);

    const vscode = await writeHostMcpConfig("vscode", dir, DEFAULT_BOARD_MCP_SERVERS);
    assert.equal(vscode, "./mcp.json");
    const vscodeMcp = JSON.parse(await readFile(join(dir, "mcp.json"), "utf8")) as unknown;
    assert.deepEqual(vscodeMcp, {
      $schema: AGENT_PLUGINS_MCP_SCHEMA,
      mcpServers: {
        "glade-board": {
          type: "stdio",
          command: "npx",
          args: ["-y", "@gladeai/agent-plugins-board", "mcp"],
        },
      },
    });

    const disabled = await writeHostMcpConfig("vscode", dir, {});
    assert.equal(disabled, null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
