import { parseHookManifest, validateHookSubcommand, type HookManifest } from "./hook-manifest.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  projectAntigravityHooks,
  projectClaudeCodeHooks,
  projectPluginHooks,
  projectVSCodeHooks,
} from "./hook-projection.ts";

const manifests: HookManifest[] = [
  { type: "policy", name: "publish-guard", events: ["PreToolUse"], tool: "terminal", subcommand: "publish-guard", timeout: 5 },
  { type: "observer", name: "audit-log", events: ["PreToolUse", "PostToolUse"], subcommand: "audit-log" },
];

void test("manifest parsing validates the authored envelope and retains meaningful values", () => {
  assert.deepEqual(parseHookManifest({ ...manifests[0], description: "Extra source metadata" }), manifests[0]);
  for (const change of [
    { type: "unknown" }, { name: " " }, { events: [] }, { events: [42] },
    { tool: false }, { timeout: "5" }, { subcommand: "../outside" }, { subcommand: "Publish_Guard" },
  ]) assert.throws(() => parseHookManifest({ ...manifests[0], ...change }));
});

void test("VS Code hook projection preserves event order, timeouts, and wycats-plugin commands", () => {
  const hooks = projectVSCodeHooks(manifests);
  assert.deepEqual(hooks, {
    PreToolUse: [
      { type: "command", command: "wycats-plugin hook publish-guard", timeout: 5 },
      { type: "command", command: "wycats-plugin hook audit-log" },
    ],
    PostToolUse: [{ type: "command", command: "wycats-plugin hook audit-log" }],
  });
  assert.deepEqual(projectVSCodeHooks([]), {});
  assert.throws(() => projectVSCodeHooks([{ ...manifests[0], subcommand: "../outside" }]), /portable wycats-plugin hook name/);
});

void test("source validation and all adapters share the portable hook subcommand contract", () => {
  for (const subcommand of ["publish-guard", "audit2", "check-release-1"]) {
    validateHookSubcommand(subcommand);
    const input = [{ ...manifests[0], subcommand }];
    assert.equal(projectVSCodeHooks(input).PreToolUse?.[0].command, `wycats-plugin hook ${subcommand}`);
    assert.equal(projectClaudeCodeHooks(input).PreToolUse?.[0].hooks[0].command, `wycats-plugin hook ${subcommand}`);
    assert.equal(
      (projectAntigravityHooks(input)["publish-guard"].PreToolUse?.[0] as { hooks: Array<{ command: string }> }).hooks[0].command,
      `wycats-plugin hook ${subcommand}`,
    );
  }
  for (const subcommand of ["", "../outside", "with space", "Upper", "has_underscore", "-leading", "$(cmd)"]) {
    const input = [{ ...manifests[0], subcommand }];
    assert.throws(() => { validateHookSubcommand(subcommand); }, /portable wycats-plugin hook name/);
    assert.throws(() => projectVSCodeHooks(input), /portable wycats-plugin hook name/);
    assert.throws(() => projectClaudeCodeHooks(input), /portable wycats-plugin hook name/);
    assert.throws(() => projectAntigravityHooks(input), /portable wycats-plugin hook name/);
  }
});

void test("Claude retains matcher groups around wycats-plugin hook commands", () => {
  assert.deepEqual(projectClaudeCodeHooks(manifests, { terminal: "Bash" }), {
    PreToolUse: [
      { matcher: "Bash", hooks: [{ type: "command", command: "wycats-plugin hook publish-guard", timeout: 5 }] },
      { hooks: [{ type: "command", command: "wycats-plugin hook audit-log" }] },
    ],
    PostToolUse: [{ hooks: [{ type: "command", command: "wycats-plugin hook audit-log" }] }],
  });
});

void test("Antigravity projects named top-level hooks without an outer hooks wrapper", () => {
  assert.deepEqual(projectAntigravityHooks(manifests, { terminal: "run_command" }), {
    "publish-guard": {
      PreToolUse: [
        { matcher: "run_command", hooks: [{ type: "command", command: "wycats-plugin hook publish-guard", timeout: 5 }] },
      ],
    },
    "audit-log": {
      PreToolUse: [
        { matcher: "*", hooks: [{ type: "command", command: "wycats-plugin hook audit-log" }] },
      ],
      PostToolUse: [
        { matcher: "*", hooks: [{ type: "command", command: "wycats-plugin hook audit-log" }] },
      ],
    },
  });
});

void test("one target manifest combines authored hooks with independent persistent delivery", () => {
  const authored = [...manifests, {
    type: "observer" as const, name: "start", events: ["SessionStart"], subcommand: "start",
  }];
  const vscode = projectPluginHooks("vscode", authored, "session-start");
  assert.ok(vscode);
  assert.equal(vscode.pluginPath, "./com.github.copilot/hooks/hooks.json");
  const vscodeHooks = vscode.document.hooks as Record<string, unknown>;
  assert.deepEqual(vscodeHooks.PreToolUse, projectVSCodeHooks(authored).PreToolUse);
  assert.deepEqual(vscodeHooks.SessionStart, [
    { type: "command", command: "wycats-plugin hook start" },
    { type: "command", command: 'wycats-plugin session-start --plugin-root "${PLUGIN_ROOT}"', timeout: 10 },
  ]);
  const claude = projectPluginHooks("claude-code", authored, "claude-project-import", { terminal: "Bash" });
  assert.deepEqual(claude?.document, { hooks: projectClaudeCodeHooks(authored, { terminal: "Bash" }) });
  const antigravity = projectPluginHooks("antigravity", manifests, "native-rules", { terminal: "run_command" });
  assert.ok(antigravity);
  assert.equal(antigravity.pluginPath, "./hooks.json");
  assert.deepEqual(antigravity.document, projectAntigravityHooks(manifests, { terminal: "run_command" }));
  const codex = projectPluginHooks("codex", [], "session-start");
  assert.ok(codex);
  assert.deepEqual(Object.keys(codex.document.hooks as Record<string, unknown>), ["SessionStart"]);
  // Persistent context can supply the only hook, or no hook at all.
  assert.ok(projectPluginHooks("vscode", [], "session-start"));
  assert.equal(projectPluginHooks("claude-code", [], "claude-project-import"), undefined);
  for (const target of ["vscode", "claude-code", "antigravity", "codex", "pi"] as const) {
    assert.equal(projectPluginHooks(target, []), undefined);
  }
});
