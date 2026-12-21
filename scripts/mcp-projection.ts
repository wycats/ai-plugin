import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface McpServerConfig {
  readonly command: string;
  readonly args?: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
}

export type McpServersMap = Readonly<Record<string, McpServerConfig>>;

export const AGENT_PLUGINS_MCP_SCHEMA =
  "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json";

/**
 * Default portable stdio MCP configuration for Board-mediated cross-agent
 * delegation (`glade-board mcp`). Invokes the managed `glade-board` launcher on
 * PATH directly (rather than `npx`, which can keep an older package pinned in
 * `~/.npm/_npx`) so `glade-board update` and `fleet update` take effect
 * automatically; keeps `targets.toml` and Board SQLite state strictly outside
 * replaceable plugin directories. Override via `mcpServers` in build config.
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

function formatPortableAgentPluginsMcpJson(servers: McpServersMap): string {
  const portableServers: Record<string, Record<string, unknown>> = {};
  for (const [name, cfg] of Object.entries(servers)) {
    portableServers[name] = {
      type: "stdio",
      command: cfg.command,
      ...(cfg.args ? { args: [...cfg.args] } : {}),
      ...(cfg.env ? { env: { ...cfg.env } } : {}),
    };
  }
  return (
    JSON.stringify(
      {
        $schema: AGENT_PLUGINS_MCP_SCHEMA,
        mcpServers: portableServers,
      },
      null,
      2,
    ) + "\n"
  );
}

export type McpHostTarget = "antigravity" | "claude-code" | "codex" | "vscode";

function isGladeBoardServer(name: string, cfg: McpServerConfig): boolean {
  if (name === "glade-board") return true;
  if (cfg.command.includes("glade-board")) return true;
  return cfg.args?.some((arg) => arg.includes("glade-board")) ?? false;
}

function resolveTargetMcpServers(
  target: McpHostTarget,
  servers: McpServersMap,
): McpServersMap {
  const resolved: Record<string, McpServerConfig> = {};
  for (const [name, cfg] of Object.entries(servers)) {
    if (!isGladeBoardServer(name, cfg)) {
      resolved[name] = cfg;
      continue;
    }
    resolved[name] = {
      ...cfg,
      env: {
        GLADE_ORIGIN_HOST: target,
        ...cfg.env,
      },
    };
  }
  return resolved;
}

/**
 * Write host-native MCP registration files for each supported caller target:
 * - Antigravity: `mcp_config.json` at plugin root
 * - Claude Code: `.mcp.json` at plugin root
 * - Codex:       `.mcp.json` at plugin root (referenced by `.codex-plugin/plugin.json` `mcpServers`)
 * - VS Code:     `mcp.json` (Agent Plugins 1.0 portable MCP format with `$schema` and `type: "stdio"`)
 */
export async function writeHostMcpConfig(
  target: McpHostTarget,
  outDir: string,
  servers: McpServersMap,
): Promise<string | null> {
  if (Object.keys(servers).length === 0) return null;
  const resolved = resolveTargetMcpServers(target, servers);
  if (target === "vscode") {
    await writeFile(join(outDir, "mcp.json"), formatPortableAgentPluginsMcpJson(resolved));
    return "./mcp.json";
  }
  const filename = target === "antigravity" ? "mcp_config.json" : ".mcp.json";
  await writeFile(join(outDir, filename), formatMcpServersJson(resolved));
  return `./${filename}`;
}
