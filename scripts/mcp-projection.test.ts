import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DEFAULT_BOARD_MCP_SERVERS, writeHostMcpConfig } from "./mcp-projection.ts";

test("projects glade-board stdio MCP config to host-native filenames", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ai-plugin-mcp-"));
  try {
    const agy = await writeHostMcpConfig("antigravity", dir, DEFAULT_BOARD_MCP_SERVERS);
    assert.equal(agy, "./mcp_config.json");
    const agyJson = JSON.parse(await readFile(join(dir, "mcp_config.json"), "utf8"));
    assert.deepEqual(agyJson, {
      mcpServers: {
        "glade-board": { command: "glade-board", args: ["mcp"] },
      },
    });

    const codex = await writeHostMcpConfig("codex", dir, DEFAULT_BOARD_MCP_SERVERS);
    assert.equal(codex, "./.mcp.json");
    const dotMcp = JSON.parse(await readFile(join(dir, ".mcp.json"), "utf8"));
    assert.deepEqual(dotMcp, agyJson);

    const disabled = await writeHostMcpConfig("vscode", dir, {});
    assert.equal(disabled, null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
