import { existsSync } from "node:fs";
import {
  chmod,
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  realpath,
  rename,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, posix, resolve, win32 } from "node:path";
import { pathToFileURL } from "node:url";
import {
  applyEdits,
  modify as modifyJsonc,
  parse as parseJsonc,
  printParseErrorCode,
  type ParseError,
} from "jsonc-parser";
import { z } from "zod";
import {
  formatAntigravityServerEntry,
  formatClaudeCodeServerEntry,
  formatCodexServerToml,
  formatVscodeServerEntry,
  resolveServerForTarget,
  type McpHostTarget,
  type McpServerConfig,
} from "./mcp-projection.ts";

export const ALL_MCP_HOST_TARGETS: readonly McpHostTarget[] = [
  "antigravity",
  "claude-code",
  "codex",
  "vscode",
];

const mcpHostTargetSchema = z.enum([
  "antigravity",
  "claude-code",
  "codex",
  "vscode",
]);

const antigravityOptionsSchema = z.strictObject({
  tools: z
    .record(
      z.string(),
      z.strictObject({
        eager: z.boolean().optional(),
      }),
    )
    .optional(),
});

const codexOptionsSchema = z.strictObject({
  envVars: z.array(z.string()).optional(),
  startupTimeoutSec: z.number().int().positive().optional(),
  enabled: z.boolean().optional(),
});

const targetOverrideSchema = z.strictObject({
  args: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
  cwd: z.string().min(1).optional(),
});

const workstationStdioServerSchema = z.strictObject({
  type: z.literal("stdio").optional(),
  command: z.string().min(1),
  args: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
  cwd: z.string().min(1).optional(),
  originEnv: z.string().optional(),
  targets: z.array(mcpHostTargetSchema).min(1),
  targetOverrides: z
    .partialRecord(mcpHostTargetSchema, targetOverrideSchema)
    .optional(),
  antigravity: antigravityOptionsSchema.optional(),
  codex: codexOptionsSchema.optional(),
});

const workstationHttpServerSchema = z.strictObject({
  type: z.literal("http"),
  url: z.url(),
  headers: z.record(z.string(), z.string()).optional(),
  targets: z.array(mcpHostTargetSchema).min(1),
  antigravity: antigravityOptionsSchema.optional(),
  codex: codexOptionsSchema.optional(),
});

export const workstationServerSchema = z.union([
  workstationStdioServerSchema,
  workstationHttpServerSchema,
]);

export const workstationCatalogSchema = z.strictObject({
  schemaVersion: z.literal(1),
  servers: z.record(z.string().min(1), workstationServerSchema),
  expectedHostOwned: z
    .partialRecord(mcpHostTargetSchema, z.array(z.string().min(1)))
    .optional(),
});

export type WorkstationServer = z.infer<typeof workstationServerSchema>;
export type WorkstationCatalog = z.infer<typeof workstationCatalogSchema>;

const machineHostOverrideSchema = z.strictObject({
  configPath: z.string().min(1).optional(),
  enabled: z.boolean().optional(),
  pluginRoots: z.array(z.string().min(1)).optional(),
});

export const machineOverlaySchema = z.strictObject({
  schemaVersion: z.literal(1),
  binDirs: z.array(z.string().min(1)).optional(),
  commands: z.record(z.string().min(1), z.string().min(1)).optional(),
  vars: z.record(z.string().min(1), z.string()).optional(),
  disabledServers: z.array(z.string().min(1)).optional(),
  hosts: z
    .partialRecord(mcpHostTargetSchema, machineHostOverrideSchema)
    .optional(),
});

export type MachineOverlay = z.infer<typeof machineOverlaySchema>;

export const managedHostStateSchema = z.strictObject({
  configPath: z.string().min(1),
  servers: z.array(z.string()),
});

export type ManagedHostState = z.infer<typeof managedHostStateSchema>;

export const managedStateSchema = z.strictObject({
  schemaVersion: z.literal(1),
  hosts: z.partialRecord(
    mcpHostTargetSchema,
    z.union([z.array(z.string()), managedHostStateSchema]),
  ),
});

export type ManagedState = z.infer<typeof managedStateSchema>;

export function expandHome(
  inputPath: string,
  home = homedir(),
  platform: NodeJS.Platform = process.platform,
): string {
  const pathApi = platform === "win32" ? win32 : posix;
  if (inputPath === "~") return home;
  if (inputPath.startsWith("~/") || inputPath.startsWith("~\\")) {
    return pathApi.join(home, inputPath.slice(2));
  }
  return inputPath;
}

export function defaultHostConfigPath(
  target: McpHostTarget,
  platform: NodeJS.Platform = process.platform,
  home = homedir(),
  env: NodeJS.ProcessEnv = process.env,
): string {
  switch (target) {
    case "antigravity":
      return join(home, ".gemini", "config", "mcp_config.json");
    case "claude-code":
      return join(home, ".claude.json");
    case "codex":
      return join(home, ".codex", "config.toml");
    case "vscode": {
      if (platform === "darwin") {
        return join(
          home,
          "Library",
          "Application Support",
          "Code",
          "User",
          "mcp.json",
        );
      }
      if (platform === "win32") {
        const appData = env.APPDATA ?? join(home, "AppData", "Roaming");
        return join(appData, "Code", "User", "mcp.json");
      }
      const xdgConfig = env.XDG_CONFIG_HOME ?? join(home, ".config");
      return join(xdgConfig, "Code", "User", "mcp.json");
    }
  }
}

export function defaultPluginRoots(
  target: McpHostTarget,
  home = homedir(),
): string[] {
  switch (target) {
    case "antigravity":
      return [join(home, ".gemini", "config", "plugins")];
    case "claude-code":
      return [join(home, ".claude", "plugins", "cache")];
    case "codex":
      return [join(home, ".codex", "plugins", "cache")];
    case "vscode":
      return [join(home, ".vscode", "agent-plugins")];
  }
}

const TEMPLATE_RE = /\$\{(target|machine\.([A-Za-z0-9_.-]+))\}/g;

export function substituteTemplates(
  value: string,
  context: {
    readonly target: McpHostTarget;
    readonly machineVars: Readonly<Record<string, string>>;
  },
): string {
  return value.replace(
    TEMPLATE_RE,
    (_full, token: string, machineKey: string | undefined) => {
      if (token === "target") {
        return context.target;
      }
      if (machineKey !== undefined) {
        if (!Object.hasOwn(context.machineVars, machineKey)) {
          throw new Error(
            `Missing machine overlay variable "${machineKey}" referenced by "\${machine.${machineKey}}"`,
          );
        }
        return context.machineVars[machineKey];
      }
      return _full;
    },
  );
}

export interface CommandResolution {
  readonly command: string;
  readonly resolvedFrom: "override" | "path" | "binDir" | "unresolved";
  readonly exists: boolean;
}

export function resolveCommandPath(
  command: string,
  machine: MachineOverlay,
  options?: {
    readonly platform?: NodeJS.Platform;
    readonly home?: string;
    readonly fileExists?: (filePath: string) => boolean;
  },
): CommandResolution {
  const platform = options?.platform ?? process.platform;
  const home = options?.home ?? homedir();
  const fileExists = options?.fileExists ?? existsSync;
  const pathApi = platform === "win32" ? win32 : posix;

  const explicit = machine.commands?.[command];
  if (explicit !== undefined) {
    const expanded = expandHome(explicit, home, platform);
    return {
      command: expanded,
      resolvedFrom: "override",
      exists: fileExists(expanded),
    };
  }

  if (
    pathApi.isAbsolute(command) ||
    command.startsWith("~/") ||
    command.startsWith("~\\") ||
    command.includes("/") ||
    command.includes("\\")
  ) {
    const expanded = expandHome(command, home, platform);
    return {
      command: expanded,
      resolvedFrom: "path",
      exists: fileExists(expanded),
    };
  }

  const candidates =
    platform === "win32"
      ? [command, `${command}.cmd`, `${command}.exe`, `${command}.bat`]
      : [command];

  for (const rawDir of machine.binDirs ?? []) {
    const dir = expandHome(rawDir, home, platform);
    for (const candidate of candidates) {
      const fullPath = pathApi.join(dir, candidate);
      if (fileExists(fullPath)) {
        return {
          command: fullPath,
          resolvedFrom: "binDir",
          exists: true,
        };
      }
    }
  }

  return {
    command,
    resolvedFrom: "unresolved",
    exists: false,
  };
}

export function resolveCatalogForTarget(
  target: McpHostTarget,
  catalog: WorkstationCatalog,
  machine: MachineOverlay,
  options?: {
    readonly platform?: NodeJS.Platform;
    readonly home?: string;
    readonly fileExists?: (filePath: string) => boolean;
  },
): Readonly<Record<string, McpServerConfig>> {
  const disabled = new Set(machine.disabledServers ?? []);
  const machineVars = machine.vars ?? {};
  const resolved: Record<string, McpServerConfig> = {};

  for (const [name, entry] of Object.entries(catalog.servers)) {
    if (disabled.has(name) || !entry.targets.includes(target)) {
      continue;
    }

    if (entry.type === "http") {
      const headers = entry.headers
        ? Object.fromEntries(
            Object.entries(entry.headers).map(([k, v]) => [
              k,
              substituteTemplates(v, { target, machineVars }),
            ]),
          )
        : undefined;

      resolved[name] = {
        type: "http",
        url: substituteTemplates(entry.url, { target, machineVars }),
        ...(headers ? { headers } : {}),
        ...(entry.antigravity ? { antigravity: entry.antigravity } : {}),
        ...(entry.codex ? { codex: entry.codex } : {}),
      };
      continue;
    }

    const override = entry.targetOverrides?.[target];
    const cmdResolution = resolveCommandPath(entry.command, machine, options);
    const rawArgs = override?.args ?? entry.args;
    const args = rawArgs?.map((arg) =>
      substituteTemplates(arg, { target, machineVars }),
    );
    const mergedEnvEntries = {
      ...entry.env,
      ...override?.env,
    };
    const envKeys = Object.keys(mergedEnvEntries);
    const env =
      envKeys.length > 0
        ? Object.fromEntries(
            envKeys.map((k) => [
              k,
              substituteTemplates(mergedEnvEntries[k] ?? "", {
                target,
                machineVars,
              }),
            ]),
          )
        : undefined;
    const rawCwd = override?.cwd ?? entry.cwd;
    const cwd = rawCwd
      ? expandHome(
          substituteTemplates(rawCwd, { target, machineVars }),
          options?.home ?? homedir(),
          options?.platform ?? process.platform,
        )
      : undefined;

    resolved[name] = resolveServerForTarget(target, name, {
      command: cmdResolution.command,
      ...(args ? { args } : {}),
      ...(env ? { env } : {}),
      ...(cwd ? { cwd } : {}),
      ...(entry.originEnv !== undefined ? { originEnv: entry.originEnv } : {}),
      ...(entry.antigravity ? { antigravity: entry.antigravity } : {}),
      ...(entry.codex ? { codex: entry.codex } : {}),
    });
  }

  return resolved;
}

export type ServerSyncActionKind = "add" | "update" | "remove" | "unchanged";

export interface ServerSyncAction {
  readonly server: string;
  readonly action: ServerSyncActionKind;
}

export interface HostPatchResult {
  readonly changed: boolean;
  readonly nextText: string;
  readonly actions: readonly ServerSyncAction[];
  readonly ownedServers: readonly string[];
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJson(item)).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseJsoncStrict(raw: string, sourceLabel: string): unknown {
  const errors: ParseError[] = [];
  const parsed: unknown = parseJsonc(raw, errors, {
    allowTrailingComma: true,
  });
  if (errors.length > 0) {
    const details = errors
      .slice(0, 5)
      .map(
        (err) =>
          `${printParseErrorCode(err.error)} at offset ${String(err.offset)}`,
      )
      .join(", ");
    throw new Error(`Invalid JSONC syntax in ${sourceLabel}: ${details}`);
  }
  return parsed;
}

function patchJsonObjectMap(
  currentText: string | null,
  topKey: "mcpServers",
  desiredEntries: Readonly<Record<string, Record<string, unknown>>>,
  previouslyOwned: readonly string[],
): HostPatchResult {
  const root: Record<string, unknown> =
    currentText && currentText.trim().length > 0
      ? (JSON.parse(currentText) as Record<string, unknown>)
      : {};
  if (!isPlainRecord(root)) {
    throw new Error("Expected JSON root object in host config.");
  }

  const existingMap: Record<string, unknown> = isPlainRecord(root[topKey])
    ? { ...root[topKey] }
    : {};
  const actions: ServerSyncAction[] = [];

  for (const [name, entry] of Object.entries(desiredEntries)) {
    if (!(name in existingMap)) {
      actions.push({ server: name, action: "add" });
    } else if (stableJson(existingMap[name]) !== stableJson(entry)) {
      actions.push({ server: name, action: "update" });
    } else {
      actions.push({ server: name, action: "unchanged" });
    }
    existingMap[name] = entry;
  }

  const desiredNames = new Set(Object.keys(desiredEntries));
  for (const oldName of previouslyOwned) {
    if (!desiredNames.has(oldName) && oldName in existingMap) {
      Reflect.deleteProperty(existingMap, oldName);
      actions.push({ server: oldName, action: "remove" });
    }
  }

  const changed = actions.some((a) => a.action !== "unchanged");
  const nextRoot = { ...root, [topKey]: existingMap };
  const nextText = changed
    ? JSON.stringify(nextRoot, null, 2) + "\n"
    : (currentText ?? JSON.stringify(nextRoot, null, 2) + "\n");

  return {
    changed,
    nextText,
    actions,
    ownedServers: Object.keys(desiredEntries).sort(),
  };
}

export function patchAntigravityJson(
  currentText: string | null,
  desiredServers: Readonly<Record<string, McpServerConfig>>,
  previouslyOwned: readonly string[],
): HostPatchResult {
  const entries: Record<string, Record<string, unknown>> = {};
  for (const [name, cfg] of Object.entries(desiredServers)) {
    entries[name] = formatAntigravityServerEntry(cfg);
  }
  return patchJsonObjectMap(
    currentText,
    "mcpServers",
    entries,
    previouslyOwned,
  );
}

export function patchClaudeJson(
  currentText: string | null,
  desiredServers: Readonly<Record<string, McpServerConfig>>,
  previouslyOwned: readonly string[],
): HostPatchResult {
  const entries: Record<string, Record<string, unknown>> = {};
  for (const [name, cfg] of Object.entries(desiredServers)) {
    entries[name] = formatClaudeCodeServerEntry(cfg, { includeType: true });
  }
  return patchJsonObjectMap(
    currentText,
    "mcpServers",
    entries,
    previouslyOwned,
  );
}

export function patchVscodeJsonc(
  currentText: string | null,
  desiredServers: Readonly<Record<string, McpServerConfig>>,
  previouslyOwned: readonly string[],
): HostPatchResult {
  const baseText =
    currentText && currentText.trim().length > 0
      ? currentText
      : '{\n  "servers": {},\n  "inputs": []\n}\n';
  const parsed: unknown = parseJsoncStrict(baseText, "VS Code mcp.json");
  if (!isPlainRecord(parsed)) {
    throw new Error("Expected JSON root object in VS Code mcp.json.");
  }
  const root = parsed;
  const existingServers = isPlainRecord(root.servers) ? root.servers : {};

  let nextText = baseText;
  const actions: ServerSyncAction[] = [];
  const formattingOptions = { insertSpaces: true, tabSize: 2, eol: "\n" };

  for (const [name, cfg] of Object.entries(desiredServers)) {
    const entry = formatVscodeServerEntry(cfg);
    if (!(name in existingServers)) {
      actions.push({ server: name, action: "add" });
    } else if (stableJson(existingServers[name]) !== stableJson(entry)) {
      actions.push({ server: name, action: "update" });
    } else {
      actions.push({ server: name, action: "unchanged" });
      continue;
    }
    const edits = modifyJsonc(nextText, ["servers", name], entry, {
      formattingOptions,
    });
    nextText = applyEdits(nextText, edits);
  }

  const desiredNames = new Set(Object.keys(desiredServers));
  for (const oldName of previouslyOwned) {
    if (!desiredNames.has(oldName) && oldName in existingServers) {
      const edits = modifyJsonc(nextText, ["servers", oldName], undefined, {
        formattingOptions,
      });
      nextText = applyEdits(nextText, edits);
      actions.push({ server: oldName, action: "remove" });
    }
  }

  if (!nextText.endsWith("\n")) {
    nextText += "\n";
  }

  const changed = actions.some((a) => a.action !== "unchanged");
  return {
    changed,
    nextText: changed ? nextText : baseText,
    actions,
    ownedServers: Object.keys(desiredServers).sort(),
  };
}

interface TomlBlock {
  readonly serverName: string | null;
  readonly isMcpSection: boolean;
  readonly headerKeys: readonly string[] | null;
  readonly text: string;
}

interface ParsedTomlHeader {
  readonly kind: "table" | "array";
  readonly keys: readonly string[];
}

function isTomlWhitespace(ch: string | undefined): boolean {
  return ch === " " || ch === "\t";
}

function isTomlBareKeyChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9_-]/.test(ch);
}

function decodeTomlBasicString(rawQuoted: string): string | null {
  try {
    // Support TOML \UXXXXXXXX 8-digit unicode escapes alongside standard JSON escapes.
    const jsonSafe = rawQuoted.replace(
      /\\U([0-9A-Fa-f]{8})/g,
      (_match, hex: string) => {
        const codePoint = Number.parseInt(hex, 16);
        return String.fromCodePoint(codePoint);
      },
    );
    return JSON.parse(jsonSafe) as string;
  } catch {
    return null;
  }
}

function parseTomlDottedKeysAt(
  line: string,
  startIndex: number,
): { readonly keys: readonly string[]; readonly nextIndex: number } | null {
  let i = startIndex;
  const keys: string[] = [];

  for (;;) {
    while (i < line.length && isTomlWhitespace(line[i])) i += 1;
    if (i >= line.length) return null;
    const ch = line[i];

    if (ch === '"') {
      const start = i;
      i += 1;
      let closed = false;
      while (i < line.length) {
        if (line[i] === "\\") {
          i += 2;
          continue;
        }
        if (line[i] === '"') {
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      if (!closed) return null;
      const decoded = decodeTomlBasicString(line.slice(start, i));
      if (decoded === null) return null;
      keys.push(decoded);
    } else if (ch === "'") {
      const start = i + 1;
      const end = line.indexOf("'", start);
      if (end === -1) return null;
      keys.push(line.slice(start, end));
      i = end + 1;
    } else if (isTomlBareKeyChar(ch)) {
      const start = i;
      while (i < line.length && isTomlBareKeyChar(line[i])) i += 1;
      keys.push(line.slice(start, i));
    } else {
      return null;
    }

    while (i < line.length && isTomlWhitespace(line[i])) i += 1;
    if (line[i] === ".") {
      i += 1;
      continue;
    }
    break;
  }

  return keys.length > 0 ? { keys, nextIndex: i } : null;
}

function parseTomlAssignmentKeys(line: string): readonly string[] | null {
  let i = 0;
  while (i < line.length && isTomlWhitespace(line[i])) i += 1;
  if (i >= line.length || line[i] === "#" || line[i] === "[") return null;
  const parsed = parseTomlDottedKeysAt(line, i);
  if (!parsed) return null;
  let next = parsed.nextIndex;
  while (next < line.length && isTomlWhitespace(line[next])) next += 1;
  if (line[next] !== "=") return null;
  return parsed.keys;
}

function parseTomlTableHeader(line: string): ParsedTomlHeader | null {
  let i = 0;
  while (i < line.length && isTomlWhitespace(line[i])) i += 1;
  if (line[i] !== "[") return null;

  const isArray = line[i + 1] === "[";
  i += isArray ? 2 : 1;

  const parsed = parseTomlDottedKeysAt(line, i);
  if (!parsed) return null;
  i = parsed.nextIndex;

  if (isArray) {
    if (line[i] !== "]" || line[i + 1] !== "]") return null;
    i += 2;
  } else {
    if (line[i] !== "]") return null;
    i += 1;
  }

  while (i < line.length && isTomlWhitespace(line[i])) i += 1;
  if (i < line.length && line[i] !== "#") return null;

  return {
    kind: isArray ? "array" : "table",
    keys: parsed.keys,
  };
}

function parseMcpServerNameFromTomlHeader(
  header: ParsedTomlHeader,
): string | null {
  if (header.kind !== "table") return null;
  if (header.keys.length < 2 || header.keys[0] !== "mcp_servers") return null;
  return header.keys[1] ?? null;
}

type TomlMultilineState = null | '"""' | "'''";

function advanceTomlMultilineState(
  line: string,
  initialState: TomlMultilineState,
): TomlMultilineState {
  let state = initialState;
  let i = 0;

  while (i < line.length) {
    if (state === '"""') {
      if (line[i] === "\\") {
        i += 2;
        continue;
      }
      if (line.startsWith('"""', i)) {
        let runEnd = i + 3;
        while (runEnd < line.length && line[runEnd] === '"' && runEnd - i < 5) {
          runEnd += 1;
        }
        i = runEnd;
        state = null;
        continue;
      }
      i += 1;
      continue;
    }

    if (state === "'''") {
      if (line.startsWith("'''", i)) {
        let runEnd = i + 3;
        while (runEnd < line.length && line[runEnd] === "'" && runEnd - i < 5) {
          runEnd += 1;
        }
        i = runEnd;
        state = null;
        continue;
      }
      i += 1;
      continue;
    }

    const ch = line[i];
    if (ch === "#") {
      break;
    }
    if (line.startsWith('"""', i)) {
      state = '"""';
      i += 3;
      continue;
    }
    if (line.startsWith("'''", i)) {
      state = "'''";
      i += 3;
      continue;
    }
    if (ch === '"') {
      i += 1;
      while (i < line.length) {
        if (line[i] === "\\") {
          i += 2;
          continue;
        }
        if (line[i] === '"') {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === "'") {
      i += 1;
      while (i < line.length && line[i] !== "'") {
        i += 1;
      }
      if (i < line.length) i += 1;
      continue;
    }
    i += 1;
  }

  return state;
}

function splitTomlBlocks(content: string): TomlBlock[] {
  const lines = content.split(/\r?\n/);
  const blocks: TomlBlock[] = [];
  let currentLines: string[] = [];
  let currentServer: string | null = null;
  let currentIsMcp = false;
  let currentHeaderKeys: readonly string[] | null = null;
  let multilineState: TomlMultilineState = null;

  const flush = (): void => {
    if (currentLines.length === 0) return;
    blocks.push({
      serverName: currentServer,
      isMcpSection: currentIsMcp,
      headerKeys: currentHeaderKeys,
      text: currentLines.join("\n"),
    });
  };

  for (const line of lines) {
    const header = multilineState === null ? parseTomlTableHeader(line) : null;
    if (header) {
      flush();
      const serverName = parseMcpServerNameFromTomlHeader(header);
      currentLines = [line];
      currentServer = serverName;
      currentIsMcp = serverName !== null;
      currentHeaderKeys = header.kind === "table" ? header.keys : null;
    } else {
      currentLines.push(line);
      multilineState = advanceTomlMultilineState(line, multilineState);
    }
  }
  flush();
  return blocks;
}

function findInlineMcpServerDeclarations(blocks: readonly TomlBlock[]): {
  readonly inlineRootTable: boolean;
  readonly servers: ReadonlySet<string>;
} {
  let inlineRootTable = false;
  const servers = new Set<string>();

  for (let blockIdx = 0; blockIdx < blocks.length; blockIdx += 1) {
    const block = blocks[blockIdx];
    const isRootBlock = blockIdx === 0 && block.headerKeys === null;
    const isMcpSuperTable =
      block.headerKeys !== null &&
      block.headerKeys.length === 1 &&
      block.headerKeys[0] === "mcp_servers";

    if (!isRootBlock && !isMcpSuperTable) continue;

    let multilineState: TomlMultilineState = null;
    const blockLines = block.text.split(/\r?\n/);
    const startLine = isMcpSuperTable ? 1 : 0;

    for (let i = startLine; i < blockLines.length; i += 1) {
      const line = blockLines[i] ?? "";
      if (multilineState === null) {
        const keys = parseTomlAssignmentKeys(line);
        if (keys) {
          if (isRootBlock && keys[0] === "mcp_servers") {
            if (keys.length === 1) {
              inlineRootTable = true;
            } else if (keys.length >= 2) {
              servers.add(keys[1]);
            }
          } else if (isMcpSuperTable && keys.length >= 1) {
            servers.add(keys[0]);
          }
        }
      }
      multilineState = advanceTomlMultilineState(line, multilineState);
    }
  }

  return { inlineRootTable, servers };
}

function normalizeTomlSection(text: string): string {
  return text.trim().replace(/\r\n/g, "\n");
}

export function patchCodexToml(
  currentText: string | null,
  desiredServers: Readonly<Record<string, McpServerConfig>>,
  previouslyOwned: readonly string[],
): HostPatchResult {
  const baseText = currentText ?? "";
  const blocks = baseText.length > 0 ? splitTomlBlocks(baseText) : [];

  const inlineDecls = findInlineMcpServerDeclarations(blocks);
  const managedNames = new Set([
    ...Object.keys(desiredServers),
    ...previouslyOwned,
  ]);
  if (inlineDecls.inlineRootTable && managedNames.size > 0) {
    throw new Error(
      'Codex config.toml defines "mcp_servers" as an inline table; convert it to [mcp_servers.<name>] tables before running mcp-sync.',
    );
  }
  for (const name of managedNames) {
    if (inlineDecls.servers.has(name)) {
      throw new Error(
        `Codex config.toml defines MCP server "${name}" using inline or dotted-key syntax; convert it to a [mcp_servers.${name}] table before running mcp-sync.`,
      );
    }
  }

  const existingByServer = new Map<string, string[]>();
  for (const block of blocks) {
    if (block.serverName !== null) {
      const list = existingByServer.get(block.serverName) ?? [];
      list.push(normalizeTomlSection(block.text));
      existingByServer.set(block.serverName, list);
    }
  }

  const formattedByServer = new Map<string, string>();
  const actions: ServerSyncAction[] = [];

  for (const [name, cfg] of Object.entries(desiredServers)) {
    const rendered = normalizeTomlSection(formatCodexServerToml(name, cfg));
    formattedByServer.set(name, rendered);
    const existingList = existingByServer.get(name);
    if (!existingList) {
      actions.push({ server: name, action: "add" });
    } else if (existingList.join("\n\n") !== rendered) {
      actions.push({ server: name, action: "update" });
    } else {
      actions.push({ server: name, action: "unchanged" });
    }
  }

  const desiredNames = new Set(Object.keys(desiredServers));
  const removedNames = new Set<string>();
  for (const oldName of previouslyOwned) {
    if (!desiredNames.has(oldName) && existingByServer.has(oldName)) {
      removedNames.add(oldName);
      actions.push({ server: oldName, action: "remove" });
    }
  }

  const changed = actions.some((a) => a.action !== "unchanged");
  if (!changed) {
    return {
      changed: false,
      nextText: baseText,
      actions,
      ownedServers: Object.keys(desiredServers).sort(),
    };
  }

  const emitted = new Set<string>();
  const outputBlocks: string[] = [];
  let lastMcpIndex = -1;

  for (const block of blocks) {
    if (block.serverName === null) {
      const trimmed = block.text.trimEnd();
      if (trimmed.length > 0 || outputBlocks.length === 0) {
        outputBlocks.push(trimmed);
      }
      continue;
    }

    if (removedNames.has(block.serverName)) {
      continue;
    }

    if (formattedByServer.has(block.serverName)) {
      if (!emitted.has(block.serverName)) {
        outputBlocks.push(formattedByServer.get(block.serverName) ?? "");
        emitted.add(block.serverName);
        lastMcpIndex = outputBlocks.length - 1;
      }
      continue;
    }

    outputBlocks.push(block.text.trimEnd());
    lastMcpIndex = outputBlocks.length - 1;
  }

  const additions: string[] = [];
  for (const [name, rendered] of formattedByServer.entries()) {
    if (!emitted.has(name)) {
      additions.push(rendered);
    }
  }

  if (additions.length > 0) {
    if (lastMcpIndex >= 0) {
      outputBlocks.splice(lastMcpIndex + 1, 0, ...additions);
    } else {
      outputBlocks.push(...additions);
    }
  }

  const nextText =
    outputBlocks
      .map((chunk) => chunk.replace(/^\n+|\n+$/g, ""))
      .filter((chunk) => chunk.length > 0)
      .join("\n\n") + "\n";

  return {
    changed: true,
    nextText,
    actions,
    ownedServers: Object.keys(desiredServers).sort(),
  };
}

export interface HostSyncPlan {
  readonly target: McpHostTarget;
  readonly configPath: string;
  readonly enabled: boolean;
  readonly patch: HostPatchResult;
}

async function readOptionalFile(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, "utf8");
  } catch (err) {
    if (
      err instanceof Error &&
      "code" in err &&
      (err as NodeJS.ErrnoException).code === "ENOENT"
    ) {
      return null;
    }
    throw err;
  }
}

function normalizeConfigPath(
  filePath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const pathApi = platform === "win32" ? win32 : posix;
  const normalized = pathApi.normalize(filePath);
  return platform === "win32" ? normalized.toLowerCase() : normalized;
}

function getPreviouslyOwnedServers(
  previousState: ManagedState,
  target: McpHostTarget,
  configPath: string,
  platform: NodeJS.Platform,
): readonly string[] {
  const hostState = previousState.hosts[target];
  if (!hostState) return [];
  if (Array.isArray(hostState)) {
    return hostState;
  }
  if (
    normalizeConfigPath(hostState.configPath, platform) !==
    normalizeConfigPath(configPath, platform)
  ) {
    return [];
  }
  return hostState.servers;
}

export async function planWorkstationSync(
  catalog: WorkstationCatalog,
  machine: MachineOverlay,
  previousState: ManagedState,
  options?: {
    readonly platform?: NodeJS.Platform;
    readonly home?: string;
    readonly env?: NodeJS.ProcessEnv;
    readonly fileExists?: (filePath: string) => boolean;
  },
): Promise<readonly HostSyncPlan[]> {
  const platform = options?.platform ?? process.platform;
  const home = options?.home ?? homedir();
  const env = options?.env ?? process.env;
  const plans: HostSyncPlan[] = [];

  for (const target of ALL_MCP_HOST_TARGETS) {
    const hostOverride = machine.hosts?.[target];
    const enabled = hostOverride?.enabled ?? true;
    const configPath = hostOverride?.configPath
      ? expandHome(hostOverride.configPath, home, platform)
      : defaultHostConfigPath(target, platform, home, env);
    const prevOwned = getPreviouslyOwnedServers(
      previousState,
      target,
      configPath,
      platform,
    );

    if (!enabled) {
      plans.push({
        target,
        configPath,
        enabled: false,
        patch: {
          changed: false,
          nextText: "",
          actions: [],
          ownedServers: prevOwned,
        },
      });
      continue;
    }

    const desired = resolveCatalogForTarget(target, catalog, machine, {
      platform,
      home,
      ...(options?.fileExists ? { fileExists: options.fileExists } : {}),
    });
    const currentText = await readOptionalFile(configPath);

    let patch: HostPatchResult;
    switch (target) {
      case "antigravity":
        patch = patchAntigravityJson(currentText, desired, prevOwned);
        break;
      case "claude-code":
        patch = patchClaudeJson(currentText, desired, prevOwned);
        break;
      case "vscode":
        patch = patchVscodeJsonc(currentText, desired, prevOwned);
        break;
      case "codex":
        patch = patchCodexToml(currentText, desired, prevOwned);
        break;
    }

    plans.push({
      target,
      configPath,
      enabled: true,
      patch,
    });
  }

  return plans;
}

let atomicWriteCounter = 0;

async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  let targetPath = filePath;
  let mode = 0o600;
  try {
    const linkStat = await lstat(filePath);
    if (linkStat.isSymbolicLink()) {
      try {
        targetPath = await realpath(filePath);
      } catch (err) {
        if (
          err instanceof Error &&
          "code" in err &&
          (err as NodeJS.ErrnoException).code === "ENOENT"
        ) {
          const rawTarget = await readlink(filePath);
          targetPath = resolve(dirname(filePath), rawTarget);
        } else {
          throw err;
        }
      }
    }
    try {
      const existing = await stat(targetPath);
      mode = existing.mode & 0o777;
    } catch (err) {
      if (
        !(err instanceof Error) ||
        !("code" in err) ||
        (err as NodeJS.ErrnoException).code !== "ENOENT"
      ) {
        throw err;
      }
    }
  } catch (err) {
    if (
      !(err instanceof Error) ||
      !("code" in err) ||
      (err as NodeJS.ErrnoException).code !== "ENOENT"
    ) {
      throw err;
    }
  }

  await mkdir(dirname(targetPath), { recursive: true });
  atomicWriteCounter += 1;
  const tmpPath = `${targetPath}.tmp-${String(process.pid)}-${String(Date.now())}-${String(atomicWriteCounter)}`;
  try {
    await writeFile(tmpPath, content, { encoding: "utf8", mode });
    if (process.platform !== "win32") {
      await chmod(tmpPath, mode);
    }
    await rename(tmpPath, targetPath);
  } catch (err) {
    try {
      await unlink(tmpPath);
    } catch {
      // Ignore temp-file cleanup failure.
    }
    throw err;
  }
}

export async function applyWorkstationSync(
  plans: readonly HostSyncPlan[],
  statePath: string,
  previousState?: ManagedState,
): Promise<ManagedState> {
  let baseState = previousState;
  if (!baseState) {
    const existingText = await readOptionalFile(statePath);
    if (existingText !== null) {
      baseState = managedStateSchema.parse(
        parseJsoncStrict(existingText, `managed state at ${statePath}`),
      );
    }
  }

  const nextHosts: Partial<Record<McpHostTarget, ManagedHostState | string[]>> =
    {
      ...(baseState?.hosts ?? {}),
    };
  let anyHostWritten = false;

  const persistState = async (): Promise<ManagedState> => {
    const state: ManagedState = {
      schemaVersion: 1,
      hosts: nextHosts,
    };
    await writeFileAtomic(statePath, JSON.stringify(state, null, 2) + "\n");
    return state;
  };

  try {
    for (const plan of plans) {
      if (!plan.enabled) {
        continue;
      }
      if (plan.patch.changed) {
        await writeFileAtomic(plan.configPath, plan.patch.nextText);
        anyHostWritten = true;
      }
      nextHosts[plan.target] = {
        configPath: plan.configPath,
        servers: [...plan.patch.ownedServers],
      };
    }
  } catch (err) {
    if (anyHostWritten) {
      try {
        await persistState();
      } catch {
        // Preserve the original host write error if persisting partial state also fails.
      }
    }
    throw err;
  }

  return await persistState();
}

export type DoctorSeverity = "error" | "warn";

export interface DoctorFinding {
  readonly severity: DoctorSeverity;
  readonly code:
    | "npx_launch"
    | "missing_launcher"
    | "literal_secret"
    | "plugin_user_collision"
    | "missing_expected_host_server";
  readonly target?: McpHostTarget;
  readonly server?: string;
  readonly location: string;
  readonly message: string;
}

const SECRET_ENV_KEY_RE = /(TOKEN|SECRET|API_KEY|PASSWORD|PRIVATE_KEY|AUTH)/i;
const TEMPLATE_SECRET_RE = /^\$\{/;

function isNpxCommand(command: string, args?: readonly string[]): boolean {
  const lower = command.toLowerCase();
  if (
    lower === "npx" ||
    lower === "npx.cmd" ||
    lower.endsWith("/npx") ||
    lower.endsWith("\\npx.cmd")
  ) {
    return true;
  }
  if (
    (lower === "npm" ||
      lower === "npm.cmd" ||
      lower.endsWith("/npm") ||
      lower.endsWith("\\npm.cmd")) &&
    args?.[0] === "exec"
  ) {
    return true;
  }
  return false;
}

interface ExtractedServer {
  readonly name: string;
  readonly command?: string;
  readonly args?: readonly string[];
  readonly enabled?: boolean;
}

function extractServersFromJsonMap(
  rawText: string,
  topKey: "mcpServers" | "servers",
): ExtractedServer[] {
  const parsed: unknown = parseJsonc(rawText);
  if (!isPlainRecord(parsed)) return [];
  const section = parsed[topKey];
  if (!isPlainRecord(section)) return [];

  const results: ExtractedServer[] = [];
  for (const [name, entry] of Object.entries(section)) {
    if (!isPlainRecord(entry)) continue;
    const command =
      typeof entry.command === "string" ? entry.command : undefined;
    const args = Array.isArray(entry.args)
      ? entry.args.filter((item): item is string => typeof item === "string")
      : undefined;
    results.push({
      name,
      ...(command !== undefined ? { command } : {}),
      ...(args !== undefined ? { args } : {}),
    });
  }
  return results;
}

function extractServersFromCodexToml(rawText: string): ExtractedServer[] {
  const blocks = splitTomlBlocks(rawText);
  const byName = new Map<
    string,
    { command?: string; args?: string[]; enabled?: boolean }
  >();

  for (const block of blocks) {
    if (!block.serverName) continue;
    const state = byName.get(block.serverName) ?? {};
    for (const line of block.text.split(/\r?\n/)) {
      const cmdMatch = /^\s*command\s*=\s*"([^"]*)"/.exec(line);
      if (cmdMatch?.[1] !== undefined) {
        state.command = cmdMatch[1];
      }
      const enabledMatch = /^\s*enabled\s*=\s*(true|false)/.exec(line);
      if (enabledMatch?.[1] !== undefined) {
        state.enabled = enabledMatch[1] === "true";
      }
      const argsMatch = /^\s*args\s*=\s*(\[.*\])\s*$/.exec(line);
      if (argsMatch?.[1] !== undefined) {
        try {
          const parsedArgs: unknown = JSON.parse(argsMatch[1]);
          if (Array.isArray(parsedArgs)) {
            state.args = parsedArgs.filter(
              (item): item is string => typeof item === "string",
            );
          }
        } catch {
          // Ignore non-JSON TOML arrays during best-effort audit.
        }
      }
    }
    byName.set(block.serverName, state);
  }

  return [...byName.entries()].map(([name, info]) => ({
    name,
    ...info,
  }));
}

async function collectPluginMcpManifests(
  roots: readonly string[],
  maxDepth = 5,
): Promise<string[]> {
  const found: string[] = [];

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (
        entry.name === "mcp_config.json" ||
        entry.name === ".mcp.json" ||
        entry.name === "mcp.json"
      ) {
        found.push(fullPath);
      }
    }
  }

  for (const root of roots) {
    await walk(root, 0);
  }
  return found;
}

export async function auditWorkstation(
  catalog: WorkstationCatalog,
  machine: MachineOverlay,
  options?: {
    readonly platform?: NodeJS.Platform;
    readonly home?: string;
    readonly env?: NodeJS.ProcessEnv;
    readonly fileExists?: (filePath: string) => boolean;
  },
): Promise<readonly DoctorFinding[]> {
  const platform = options?.platform ?? process.platform;
  const home = options?.home ?? homedir();
  const env = options?.env ?? process.env;
  const findings: DoctorFinding[] = [];
  const disabled = new Set(machine.disabledServers ?? []);

  // 1. Check catalog for literal secrets and missing launchers.
  for (const [name, entry] of Object.entries(catalog.servers)) {
    if (disabled.has(name)) continue;

    if (entry.type !== "http") {
      const cmdRes = resolveCommandPath(entry.command, machine, {
        platform,
        home,
        ...(options?.fileExists ? { fileExists: options.fileExists } : {}),
      });
      if (!cmdRes.exists) {
        findings.push({
          severity: "error",
          code: "missing_launcher",
          server: name,
          location: cmdRes.command,
          message: `Catalog server "${name}" command "${entry.command}" did not resolve to an existing local launcher (${cmdRes.command}).`,
        });
      }
      if (isNpxCommand(entry.command, entry.args)) {
        findings.push({
          severity: "warn",
          code: "npx_launch",
          server: name,
          location: "workstation catalog",
          message: `Catalog server "${name}" uses npx/npm exec instead of a pinned local launcher.`,
        });
      }
      for (const [envKey, envVal] of Object.entries(entry.env ?? {})) {
        if (
          SECRET_ENV_KEY_RE.test(envKey) &&
          envVal.trim().length > 0 &&
          !TEMPLATE_SECRET_RE.test(envVal.trim())
        ) {
          findings.push({
            severity: "error",
            code: "literal_secret",
            server: name,
            location: `catalog.servers.${name}.env.${envKey}`,
            message: `Env var "${envKey}" on "${name}" looks like a literal secret; reference an env/input variable instead.`,
          });
        }
      }
    }
  }

  // 2. Audit each host's live user config and plugin manifests.
  for (const target of ALL_MCP_HOST_TARGETS) {
    const hostOverride = machine.hosts?.[target];
    if (hostOverride?.enabled === false) continue;

    const configPath = hostOverride?.configPath
      ? expandHome(hostOverride.configPath, home, platform)
      : defaultHostConfigPath(target, platform, home, env);

    const rawText = await readOptionalFile(configPath);
    const userServers =
      rawText === null
        ? []
        : target === "codex"
          ? extractServersFromCodexToml(rawText)
          : target === "vscode"
            ? extractServersFromJsonMap(rawText, "servers")
            : extractServersFromJsonMap(rawText, "mcpServers");

    const userServerNames = new Set(userServers.map((s) => s.name));
    for (const srv of userServers) {
      if (srv.enabled === false) continue;
      if (srv.command && isNpxCommand(srv.command, srv.args)) {
        findings.push({
          severity: "warn",
          code: "npx_launch",
          target,
          server: srv.name,
          location: configPath,
          message: `${target} user config launches "${srv.name}" via npx (${srv.command}).`,
        });
      }
    }

    const pluginRoots = (
      hostOverride?.pluginRoots ?? defaultPluginRoots(target, home)
    ).map((r) => expandHome(r, home, platform));
    const pluginManifests = await collectPluginMcpManifests(pluginRoots);
    const pluginServerNames = new Set<string>();

    for (const manifestPath of pluginManifests) {
      const manifestText = await readOptionalFile(manifestPath);
      if (!manifestText) continue;
      const pluginServers = extractServersFromJsonMap(
        manifestText,
        "mcpServers",
      );
      for (const srv of pluginServers) {
        pluginServerNames.add(srv.name);
        if (srv.command && isNpxCommand(srv.command, srv.args)) {
          findings.push({
            severity: "warn",
            code: "npx_launch",
            target,
            server: srv.name,
            location: manifestPath,
            message: `${target} plugin manifest launches "${srv.name}" via npx (${srv.command}).`,
          });
        }
        if (userServerNames.has(srv.name)) {
          findings.push({
            severity: "warn",
            code: "plugin_user_collision",
            target,
            server: srv.name,
            location: `${configPath} <-> ${manifestPath}`,
            message: `${target} declares "${srv.name}" in both user config and a plugin manifest (duplicate server risk).`,
          });
        }
      }
    }

    for (const expected of catalog.expectedHostOwned?.[target] ?? []) {
      if (!userServerNames.has(expected) && !pluginServerNames.has(expected)) {
        findings.push({
          severity: "warn",
          code: "missing_expected_host_server",
          target,
          server: expected,
          location: configPath,
          message: `${target} is missing expected host-owned MCP server "${expected}".`,
        });
      }
    }
  }

  return findings;
}

function parseCliArgs(argv: readonly string[]): {
  readonly command: "plan" | "apply" | "doctor";
  readonly catalogPath: string;
  readonly machinePath: string;
  readonly statePath: string;
  readonly json: boolean;
} {
  const defaultDir = join(homedir(), ".config", "agent-mcp");
  let command: "plan" | "apply" | "doctor" = "plan";
  let catalogPath = join(defaultDir, "workstation.json");
  let machinePath = join(defaultDir, "machine.json");
  let statePath = join(defaultDir, "managed-state.json");
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "plan" || arg === "apply" || arg === "doctor") {
      command = arg;
    } else if (arg === "--catalog" && argv[i + 1]) {
      catalogPath = resolve(expandHome(argv[++i] ?? ""));
    } else if (arg === "--machine" && argv[i + 1]) {
      machinePath = resolve(expandHome(argv[++i] ?? ""));
    } else if (arg === "--state" && argv[i + 1]) {
      statePath = resolve(expandHome(argv[++i] ?? ""));
    } else if (arg === "--json") {
      json = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        [
          "Usage: node scripts/mcp-sync.ts [plan|apply|doctor] [options]",
          "",
          "Options:",
          "  --catalog <path>  Path to personal catalog JSON (default: ~/.config/agent-mcp/workstation.json)",
          "  --machine <path>  Path to machine overlay JSON (default: ~/.config/agent-mcp/machine.json)",
          "  --state <path>    Path to managed state JSON (default: ~/.config/agent-mcp/managed-state.json)",
          "  --json            Emit machine-readable JSON output",
        ].join("\n"),
      );
      process.exit(0);
    }
  }

  return { command, catalogPath, machinePath, statePath, json };
}

function parseJsonValidated<T>(
  raw: string,
  filePath: string,
  schema: z.ZodType<T>,
  label: string,
): T {
  const parsed: unknown = parseJsoncStrict(raw, `${label} at ${filePath}`);
  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new Error(
      `Invalid ${label} at ${filePath}:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}

async function loadJsonValidated<T>(
  filePath: string,
  schema: z.ZodType<T>,
  label: string,
): Promise<T> {
  const raw = await readFile(filePath, "utf8");
  return parseJsonValidated(raw, filePath, schema, label);
}

export async function loadWorkstationCatalog(
  filePath: string,
): Promise<WorkstationCatalog> {
  return loadJsonValidated(
    filePath,
    workstationCatalogSchema,
    "workstation catalog",
  );
}

export async function loadMachineOverlay(
  filePath: string,
): Promise<MachineOverlay> {
  const raw = await readOptionalFile(filePath);
  if (raw === null) {
    return { schemaVersion: 1 };
  }
  return parseJsonValidated(
    raw,
    filePath,
    machineOverlaySchema,
    "machine overlay",
  );
}

async function main(): Promise<void> {
  const cli = parseCliArgs(process.argv.slice(2));
  const catalog = await loadWorkstationCatalog(cli.catalogPath);
  const machine = await loadMachineOverlay(cli.machinePath);

  if (cli.command === "doctor") {
    const findings = await auditWorkstation(catalog, machine);
    if (cli.json) {
      console.log(JSON.stringify({ findings }, null, 2));
    } else if (findings.length === 0) {
      console.log("mcp-sync doctor: all checks clean.");
    } else {
      for (const f of findings) {
        const tag = f.severity === "error" ? "ERROR" : "WARN ";
        const scope = f.target ? `[${f.target}]` : "[catalog]";
        console.log(`${tag} ${scope} ${f.code}: ${f.message} (${f.location})`);
      }
    }
    if (findings.some((f) => f.severity === "error")) {
      process.exitCode = 1;
    }
    return;
  }

  const stateText = await readOptionalFile(cli.statePath);
  const prevState: ManagedState =
    stateText !== null
      ? managedStateSchema.parse(
          parseJsoncStrict(stateText, `managed state at ${cli.statePath}`),
        )
      : { schemaVersion: 1, hosts: {} };

  const plans = await planWorkstationSync(catalog, machine, prevState);

  if (cli.command === "apply") {
    await applyWorkstationSync(plans, cli.statePath, prevState);
  }

  if (cli.json) {
    console.log(
      JSON.stringify(
        {
          command: cli.command,
          hosts: plans.map((p) => ({
            target: p.target,
            configPath: p.configPath,
            enabled: p.enabled,
            changed: p.patch.changed,
            actions: p.patch.actions,
          })),
        },
        null,
        2,
      ),
    );
    return;
  }

  const header =
    cli.command === "apply" ? "mcp-sync apply:" : "mcp-sync plan (dry-run):";
  console.log(header);
  for (const plan of plans) {
    if (!plan.enabled) {
      console.log(`  ${plan.target}: disabled`);
      continue;
    }
    const status = plan.patch.changed
      ? cli.command === "apply"
        ? "updated"
        : "would update"
      : "in sync";
    console.log(`  ${plan.target} (${plan.configPath}): ${status}`);
    for (const action of plan.patch.actions) {
      const symbol =
        action.action === "add"
          ? "+"
          : action.action === "update"
            ? "~"
            : action.action === "remove"
              ? "-"
              : "=";
      console.log(`    ${symbol} ${action.server} (${action.action})`);
    }
  }
}

const entryArg = process.argv.at(1);
const isEntrypoint =
  entryArg !== undefined &&
  import.meta.url === pathToFileURL(resolve(entryArg)).href;

if (isEntrypoint) {
  await main();
}
