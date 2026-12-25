import { validateHookSubcommand, type HookManifest } from "./hook-manifest.ts";
import type { PersistentInstructionPlan } from "./projection-plan.ts";
import type { BuildTarget } from "./target-output.ts";
import { VSCODE_PLUGIN_HOOK_PATH } from "./vscode-plugin.ts";

interface HookCommand {
  type: "command";
  command: string;
  statusMessage?: string;
  timeout?: number;
  /** Codex's inline context budget; other hosts omit this field. */
  additionalContextLimit?: number;
}

interface HookGroup {
  matcher?: string;
  hooks: HookCommand[];
}

type AntigravityHookEntry = Partial<Record<string, HookGroup[] | HookCommand[]>>;
type AntigravityHookDocument = Record<string, AntigravityHookEntry>;

const TOOL_HOOK_EVENTS = new Set(["PreToolUse", "PostToolUse"]);

export interface ProjectedHooks {
  pluginPath: string;
  document: Record<string, unknown>;
}

/** Quote ${PLUGIN_ROOT}: Local strips redundant quotes before shell-quoting, while Agent Host expands it literally. */
export function projectVSCodeHooks(
  manifests: readonly HookManifest[],
  includeContext = false,
): Partial<Record<string, HookCommand[]>> {
  const hooks: Partial<Record<string, HookCommand[]>> = {};

  for (const manifest of manifests) {
    validateHookSubcommand(manifest.subcommand);

    const handler: HookCommand = {
      type: "command",
      command: `wycats-plugin hook ${manifest.subcommand}`,
      ...(manifest.timeout !== undefined ? { timeout: manifest.timeout } : {}),
    };

    for (const event of new Set(manifest.events)) {
      (hooks[event] ??= []).push(handler);
    }
  }

  if (includeContext) {
    (hooks.SessionStart ??= []).push({
      type: "command",
      command: 'wycats-plugin session-start --plugin-root "${PLUGIN_ROOT}"',
      timeout: 10,
    });
  }

  return hooks;
}

/** Claude supplies tool matchers around grouped command handlers. */
export function projectClaudeCodeHooks(
  manifests: readonly HookManifest[],
  matchers: Record<string, string> = {},
): Partial<Record<string, HookGroup[]>> {
  const hooks: Partial<Record<string, HookGroup[]>> = {};

  for (const manifest of manifests) {
    validateHookSubcommand(manifest.subcommand);

    const group: HookGroup = {
      hooks: [{
        type: "command",
        command: `wycats-plugin hook ${manifest.subcommand}`,
        ...(manifest.timeout !== undefined ? { timeout: manifest.timeout } : {}),
      }],
    };

    if (manifest.tool && matchers[manifest.tool]) {
      group.matcher = matchers[manifest.tool];
    }

    for (const event of new Set(manifest.events)) {
      (hooks[event] ??= []).push(group);
    }
  }

  return hooks;
}

/** Antigravity uses a top-level map keyed by hook name at root ./hooks.json. */
export function projectAntigravityHooks(
  manifests: readonly HookManifest[],
  matchers: Record<string, string> = {},
): AntigravityHookDocument {
  const document: AntigravityHookDocument = {};

  for (const manifest of manifests) {
    validateHookSubcommand(manifest.subcommand);
    const entry: AntigravityHookEntry = {};
    const handler: HookCommand = {
      type: "command",
      command: `wycats-plugin hook ${manifest.subcommand}`,
      ...(manifest.timeout !== undefined ? { timeout: manifest.timeout } : {}),
    };

    for (const event of new Set(manifest.events)) {
      if (TOOL_HOOK_EVENTS.has(event)) {
        const matcher = (manifest.tool && matchers[manifest.tool]) || "*";
        const groups = (entry[event] as HookGroup[] | undefined) ?? [];
        groups.push({ matcher, hooks: [handler] });
        entry[event] = groups;
      } else {
        const handlers = (entry[event] as HookCommand[] | undefined) ?? [];
        handlers.push(handler);
        entry[event] = handlers;
      }
    }

    if (Object.keys(entry).length) {
      document[manifest.name] = entry;
    }
  }

  return document;
}

/** Assemble every registration before writing the target's one hook manifest. */
export function projectPluginHooks(
  target: BuildTarget,
  manifests: readonly HookManifest[],
  persistentDelivery?: PersistentInstructionPlan["delivery"],
  matchers: Record<string, string> = {},
): ProjectedHooks | undefined {
  const contextHook = persistentDelivery === "session-start";

  switch (target) {
    case "pi":
      return undefined;
    case "antigravity":
      return rootHookManifest("./hooks.json", projectAntigravityHooks(manifests, matchers));
    case "vscode":
      return wrappedHookManifest(VSCODE_PLUGIN_HOOK_PATH, projectVSCodeHooks(manifests, contextHook));
    case "claude-code":
      return wrappedHookManifest("./hooks/hooks.json", projectClaudeCodeHooks(manifests, matchers));
    case "codex":
      return contextHook ? wrappedHookManifest("./hooks/hooks.json", projectCodexContextHook()) : undefined;
  }
}

function wrappedHookManifest(
  pluginPath: string,
  hooks: Partial<Record<string, HookCommand[]>> | Partial<Record<string, HookGroup[]>>,
): ProjectedHooks | undefined {
  if (!Object.keys(hooks).length) return undefined;

  return { pluginPath, document: { hooks } };
}

function rootHookManifest(pluginPath: string, document: AntigravityHookDocument): ProjectedHooks | undefined {
  if (!Object.keys(document).length) return undefined;

  return { pluginPath, document };
}

/** Codex retains prior context on resume/fork. Inject at fresh-context boundaries;
 * authored policy/observer hooks remain outside this target's projection. */
function projectCodexContextHook(): Partial<Record<string, HookGroup[]>> {
  const handler: HookCommand = {
    type: "command",
    statusMessage: "Load Building together guidance",
    command: "wycats-plugin session-start",
    timeout: 10,
    additionalContextLimit: 24000,
  };

  return {
    SessionStart: [{
      matcher: "^(startup|clear|compact)$",
      hooks: [handler],
    }],
  };
}
