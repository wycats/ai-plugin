import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export type McpHostTarget = "antigravity" | "claude-code" | "codex" | "vscode";

export interface AntigravityToolSetting {
  readonly eager?: boolean;
}

export interface AntigravityServerOptions {
  readonly tools?: Readonly<Record<string, AntigravityToolSetting>>;
}

export interface CodexServerOptions {
  readonly envVars?: readonly string[];
  readonly startupTimeoutSec?: number;
  readonly enabled?: boolean;
}

export interface McpStdioServerConfig {
  readonly type?: "stdio";
  readonly command: string;
  readonly args?: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
  readonly cwd?: string;
  readonly originEnv?: string;
  readonly antigravity?: AntigravityServerOptions;
  readonly codex?: CodexServerOptions;
}

export interface McpHttpServerConfig {
  readonly type: "http";
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly antigravity?: AntigravityServerOptions;
  readonly codex?: CodexServerOptions;
}

export type McpServerConfig = McpStdioServerConfig | McpHttpServerConfig;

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
    originEnv: "GLADE_ORIGIN_HOST",
  },
};

export function isHttpServerConfig(
  cfg: McpServerConfig,
): cfg is McpHttpServerConfig {
  return cfg.type === "http";
}

function isLegacyGladeBoardServer(
  name: string,
  cfg: McpStdioServerConfig,
): boolean {
  if (name === "glade-board") return true;
  if (cfg.command.includes("glade-board")) return true;
  return cfg.args?.some((arg) => arg.includes("glade-board")) ?? false;
}

function resolveOriginEnvName(
  name: string,
  cfg: McpStdioServerConfig,
): string | undefined {
  if (cfg.originEnv !== undefined) {
    return cfg.originEnv.length > 0 ? cfg.originEnv : undefined;
  }
  return isLegacyGladeBoardServer(name, cfg) ? "GLADE_ORIGIN_HOST" : undefined;
}

export function resolveServerForTarget(
  target: McpHostTarget,
  name: string,
  cfg: McpServerConfig,
): McpServerConfig {
  if (isHttpServerConfig(cfg)) {
    return cfg;
  }

  const originEnv = resolveOriginEnvName(name, cfg);
  if (!originEnv) {
    return cfg;
  }

  return {
    ...cfg,
    env: {
      [originEnv]: target,
      ...cfg.env,
    },
  };
}

export function formatAntigravityServerEntry(
  cfg: McpServerConfig,
): Record<string, unknown> {
  const tools = cfg.antigravity?.tools;
  if (isHttpServerConfig(cfg)) {
    return {
      url: cfg.url,
      ...(cfg.headers ? { headers: { ...cfg.headers } } : {}),
      ...(tools ? { tools } : {}),
    };
  }

  return {
    command: cfg.command,
    ...(cfg.args ? { args: [...cfg.args] } : {}),
    ...(cfg.env ? { env: { ...cfg.env } } : {}),
    ...(cfg.cwd ? { cwd: cfg.cwd } : {}),
    ...(tools ? { tools } : {}),
  };
}

export function formatClaudeCodeServerEntry(
  cfg: McpServerConfig,
  options?: { readonly includeType?: boolean },
): Record<string, unknown> {
  if (isHttpServerConfig(cfg)) {
    return {
      type: "http",
      url: cfg.url,
      ...(cfg.headers ? { headers: { ...cfg.headers } } : {}),
    };
  }

  return {
    ...(options?.includeType ? { type: "stdio" } : {}),
    command: cfg.command,
    ...(cfg.args ? { args: [...cfg.args] } : {}),
    ...(cfg.env ? { env: { ...cfg.env } } : {}),
    ...(cfg.cwd ? { cwd: cfg.cwd } : {}),
  };
}

export function formatVscodeServerEntry(
  cfg: McpServerConfig,
): Record<string, unknown> {
  if (isHttpServerConfig(cfg)) {
    return {
      type: "http",
      url: cfg.url,
      ...(cfg.headers ? { headers: { ...cfg.headers } } : {}),
    };
  }

  return {
    type: "stdio",
    command: cfg.command,
    ...(cfg.args ? { args: [...cfg.args] } : {}),
    ...(cfg.env ? { env: { ...cfg.env } } : {}),
    ...(cfg.cwd ? { cwd: cfg.cwd } : {}),
  };
}

const TOML_BARE_KEY_RE = /^[A-Za-z0-9_-]+$/;

export function formatTomlKey(key: string): string {
  return TOML_BARE_KEY_RE.test(key) ? key : JSON.stringify(key);
}

function formatTomlString(value: string): string {
  return JSON.stringify(value);
}

function formatTomlStringArray(values: readonly string[]): string {
  return `[${values.map((item) => formatTomlString(item)).join(", ")}]`;
}

export function formatCodexServerToml(
  name: string,
  cfg: McpServerConfig,
): string {
  const headerKey = formatTomlKey(name);
  const lines: string[] = [`[mcp_servers.${headerKey}]`];

  if (isHttpServerConfig(cfg)) {
    lines.push(`url = ${formatTomlString(cfg.url)}`);
  } else {
    lines.push(`command = ${formatTomlString(cfg.command)}`);
    lines.push(`args = ${formatTomlStringArray(cfg.args ?? [])}`);
    if (cfg.cwd) {
      lines.push(`cwd = ${formatTomlString(cfg.cwd)}`);
    }
  }

  if (cfg.codex?.envVars && cfg.codex.envVars.length > 0) {
    lines.push(`env_vars = ${formatTomlStringArray(cfg.codex.envVars)}`);
  }
  if (cfg.codex?.startupTimeoutSec !== undefined) {
    lines.push(`startup_timeout_sec = ${String(cfg.codex.startupTimeoutSec)}`);
  }
  if (cfg.codex?.enabled !== undefined) {
    lines.push(`enabled = ${cfg.codex.enabled ? "true" : "false"}`);
  }

  if (!isHttpServerConfig(cfg) && cfg.env && Object.keys(cfg.env).length > 0) {
    lines.push("");
    lines.push(`[mcp_servers.${headerKey}.env]`);
    for (const [envKey, envVal] of Object.entries(cfg.env)) {
      lines.push(`${formatTomlKey(envKey)} = ${formatTomlString(envVal)}`);
    }
  }

  if (isHttpServerConfig(cfg) && cfg.headers && Object.keys(cfg.headers).length > 0) {
    lines.push("");
    lines.push(`[mcp_servers.${headerKey}.http_headers]`);
    for (const [headerName, headerVal] of Object.entries(cfg.headers)) {
      lines.push(`${formatTomlKey(headerName)} = ${formatTomlString(headerVal)}`);
    }
  }

  return lines.join("\n") + "\n";
}

function formatPluginMcpServersJson(
  target: Exclude<McpHostTarget, "vscode">,
  servers: McpServersMap,
): string | null {
  const formatted: Record<string, Record<string, unknown>> = {};
  for (const [name, rawCfg] of Object.entries(servers)) {
    const cfg = resolveServerForTarget(target, name, rawCfg);
    if (target === "codex" && cfg.codex) {
      const unsupported: string[] = [];
      if (cfg.codex.envVars && cfg.codex.envVars.length > 0) {
        unsupported.push("envVars");
      }
      if (cfg.codex.startupTimeoutSec !== undefined) {
        unsupported.push("startupTimeoutSec");
      }
      if (unsupported.length > 0) {
        throw new Error(
          `Codex plugin .mcp.json does not support codex TOML options (${unsupported.join(", ")}) on server "${name}". Configure these options in ~/.codex/config.toml via mcp-sync instead.`,
        );
      }
      if (cfg.codex.enabled === false) {
        continue;
      }
    }
    formatted[name] =
      target === "antigravity"
        ? formatAntigravityServerEntry(cfg)
        : formatClaudeCodeServerEntry(cfg);
  }
  if (Object.keys(formatted).length === 0) return null;
  return JSON.stringify({ mcpServers: formatted }, null, 2) + "\n";
}

function formatPortableAgentPluginsMcpJson(servers: McpServersMap): string {
  const portableServers: Record<string, Record<string, unknown>> = {};
  for (const [name, rawCfg] of Object.entries(servers)) {
    const cfg = resolveServerForTarget("vscode", name, rawCfg);
    portableServers[name] = formatVscodeServerEntry(cfg);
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
  if (target === "vscode") {
    await writeFile(
      join(outDir, "mcp.json"),
      formatPortableAgentPluginsMcpJson(servers),
    );
    return "./mcp.json";
  }
  const filename = target === "antigravity" ? "mcp_config.json" : ".mcp.json";
  const content = formatPluginMcpServersJson(target, servers);
  if (content === null) return null;
  await writeFile(join(outDir, filename), content);
  return `./${filename}`;
}
