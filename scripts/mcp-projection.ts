import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface McpServerConfig {
  readonly command: string;
  readonly args?: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
}

export type McpServersMap = Readonly<Record<string, McpServerConfig>>;

/**
 * Default portable stdio MCP configuration for Board-mediated cross-agent
 * delegation (`glade-board mcp`). Relies on `glade-board` being installed on
 * PATH (or overridden via `mcpServers` in build config); keeps `targets.toml`
 * and Board SQLite state strictly outside replaceable plugin directories.
 */
export const DEFAULT_BOARD_MCP_SERVERS: McpServersMap = {
  "glade-board": {
    command: "glade-board",
    args: ["mcp"],
  },
};

function formatMcpServersJson(servers: McpServersMap): string {
  return JSON.stringify({ mcpServers: servers }, null, 2) + "\n";
}

/**
 * Write host-native MCP registration files for each supported caller target:
 * - Antigravity: `mcp_config.json` at plugin root
 * - Claude Code: `.mcp.json` at plugin root
 * - Codex:       `.mcp.json` at plugin root (referenced by `.codex-plugin/plugin.json` `mcpServers`)
 * - VS Code:     `.mcp.json` at plugin root
 */
export async function writeHostMcpConfig(
  target: "antigravity" | "claude-code" | "codex" | "vscode",
  outDir: string,
  servers: McpServersMap,
): Promise<string | null> {
  if (Object.keys(servers).length === 0) return null;
  const filename = target === "antigravity" ? "mcp_config.json" : ".mcp.json";
  await writeFile(join(outDir, filename), formatMcpServersJson(servers));
  return `./${filename}`;
}
