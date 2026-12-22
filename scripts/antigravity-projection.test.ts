import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { parseResourceFrontmatter } from "./resource-frontmatter.ts";
import { discoverResourceFiles } from "./resource-discovery.ts";
import { loadCanonicalComposition, parseCompositionLinks, projectCompositionLinks } from "./resource-composition.ts";
import { createProjectionPlan } from "./projection-plan.ts";
import { validateAntigravityModels } from "./antigravity-projection.ts";
import { installOptions, installValidatedPackage, runWithCapturedStderr } from "./install-antigravity.ts";

const ROOT = resolve(import.meta.dirname, "..");
const exec = promisify(execFile);

void test("Antigravity package preserves canonical prose and resolves links after relocation", async () => {
  const scratch = await mkdtemp(join(tmpdir(), "antigravity package "));
  const output = join(scratch, "build");
  try {
    await exec(process.execPath, [join(ROOT, "scripts/build.ts"), "--config", "config.antigravity.example.json", "--output", output], { cwd: ROOT });
    const loaded = await loadCanonicalComposition(ROOT, await discoverResourceFiles(ROOT));
    assert.ok(loaded.composition);
    const composition = loaded.composition;
    const plan = createProjectionPlan(composition, "antigravity", output);
    assert.equal(plan.includesSourceHooks, true);
    assert.equal(plan.persistentInstructions?.delivery, "native-rules");
    const installed = join(scratch, "installed elsewhere");
    await cp(output, installed, { recursive: true });
    let links = 0;
    for (const { resource, outputPath, pluginPath } of plan.resources) {
      const original = await readFile(resource.sourcePath, "utf8");
      const expected = projectCompositionLinks(original, resource.sourcePath, outputPath, composition, plan.outputBySourcePath);
      const actual = await readFile(outputPath, "utf8");
      assert.equal(parseResourceFrontmatter(actual).body, parseResourceFrontmatter(expected).body, resource.identity);
      for (const link of parseCompositionLinks(actual).links) {
        assert.ok((await readFile(resolve(dirname(join(installed, pluginPath)), link.destination))).length);
        links++;
      }
    }
    assert.ok(links > 100);
    const rules = plan.resources.filter(({ resource }) => resource.persistentContext);
    assert.ok(rules.length >= 2);
    for (const rule of rules) {
      assert.equal(parseResourceFrontmatter(await readFile(rule.outputPath, "utf8")).data.trigger, "always_on");
    }
    for (const name of ["recon", "recon-worker", "editorial-reader", "rfc-author"]) {
      const { data } = parseResourceFrontmatter(await readFile(join(output, "agents", `${name}.md`), "utf8"));
      assert.equal(data.name, name);
      assert.equal(data.subagent, true);
      assert.equal(data.mainAgent, name === "recon");
      assert.equal(data["user-invocable"], undefined);
      assert.equal(data.commandExecutionPolicy, "sandbox");
      if (name !== "editorial-reader") {
        assert.ok(Array.isArray(data.tools));
        assert.ok(data.tools.includes("send_message"));
        assert.equal(data.tools.includes("invoke_subagent"), name === "recon");
        assert.equal(data.tools.includes("write_to_file"), name === "rfc-author");
        assert.equal(data.tools.includes("replace_file_content"), name === "rfc-author");
        assert.equal(new Set(data.tools).size, data.tools.length);
      }
    }
    for (const { resource, outputPath } of plan.resources.filter(({ resource }) => resource.activation)) {
      const { data } = parseResourceFrontmatter(await readFile(outputPath, "utf8"));
      assert.equal(data["disable-model-invocation"], resource.activation?.invocation === "explicit");
      assert.equal(data["disable-slash-command"], !resource.activation?.userInvocable);
      assert.equal(data["user-invocable"], undefined);
      assert.equal(data.invocation, undefined);
    }
    const manifest = JSON.parse(await readFile(join(output, "plugin.json"), "utf8")) as { name: string };
    assert.equal(manifest.name, "wycats");
    const capabilities = JSON.parse(await readFile(join(output, "projection-capabilities.json"), "utf8")) as {
      activation: { hiddenSkillVisibility: string };
      hooks: string;
      defaultToolMapping: { available: string[] };
    };
    assert.equal(capabilities.activation.hiddenSkillVisibility, "disable-slash-command");
    assert.ok(capabilities.hooks.includes("hooks.json"));
    assert.ok(capabilities.defaultToolMapping.available.includes("file editing"));
    const rootHooks = JSON.parse(await readFile(join(output, "hooks.json"), "utf8")) as {
      "publish-guard": { PreToolUse: Array<{ matcher: string; hooks: Array<{ command: string; timeout?: number }> }> };
    };
    assert.equal(rootHooks["publish-guard"].PreToolUse[0].matcher, "run_command");
    assert.equal(rootHooks["publish-guard"].PreToolUse[0].hooks[0].command, "wycats-plugin hook publish-guard");
    await assert.rejects(readFile(join(output, "hooks/hooks.json")), { code: "ENOENT" });
    await assert.rejects(readFile(join(output, "scripts/persistent-context-hook.mjs")), { code: "ENOENT" });
    await assert.rejects(readFile(join(output, "package.json")), { code: "ENOENT" });
  } finally { await rm(scratch, { recursive: true, force: true }); }
});

void test("Antigravity model validation precedes output cleanup", async () => {
  validateAntigravityModels({ fast: "pro", balanced: "flash", auxiliary: null, other: "inherit" });
  assert.throws(() => { validateAntigravityModels({ fast: "claude-opus" }); }, /Antigravity model role/);
  const scratch = await mkdtemp(join(tmpdir(), "antigravity-preflight-"));
  try {
    const config = join(scratch, "bad.json");
    await writeFile(config, JSON.stringify({ target: "antigravity", models: { fast: "provider/model" }, toolGroups: {} }));
    const sentinel = join(scratch, "keep.txt");
    await writeFile(sentinel, "existing output");
    await assert.rejects(exec(process.execPath, [join(ROOT, "scripts/build.ts"), "--config", config, "--output", scratch]), /Antigravity model role/);
    assert.equal(await readFile(sentinel, "utf8"), "existing output");
  } finally { await rm(scratch, { recursive: true, force: true }); }
});

void test("installer parses explicit paths and rejects missing or unknown options", () => {
  assert.deepEqual(installOptions(["--", "--config", "custom config.json", "--agy", "/some path/agy", "--dry-run"]), {
    config: "custom config.json", agy: "/some path/agy", dryRun: true,
  });
  assert.throws(() => installOptions(["--config"]), /Missing value/);
  assert.throws(() => installOptions(["--agy", "--dry-run"]), /Missing value/);
  assert.throws(() => installOptions(["--force"]), /Unknown option/);
});


void test("installer stops on host validation failure and dry-run leaves installation alone", () => {
  const installed = { revision: "previous" };
  const calls: string[][] = [];
  const runner = (command: string, args: string[]) => {
    assert.equal(command, "/path with spaces/agy");
    calls.push(args);
    if (args[1] === "validate") throw new Error("host rejected package");
    installed.revision = "new";
  };
  assert.throws(() => { installValidatedPackage("/path with spaces/agy", "/package with spaces", false, runner); }, /host rejected/);
  assert.equal(installed.revision, "previous");
  assert.equal(calls.length, 1);
  const acceptingRunner = (_command: string, args: string[]) => {
    calls.push(args);
    if (args[1] === "install") installed.revision = "new";
  };
  installValidatedPackage("agy", "/package with spaces", true, acceptingRunner);
  assert.equal(installed.revision, "previous");
  installValidatedPackage("agy", "/package with spaces", false, acceptingRunner);
  assert.equal(installed.revision, "new");
  assert.deepEqual(calls.at(-1), ["plugin", "install", "/package with spaces"]);
});

void test("installer retries transient Windows file-lock stderr from child process", async () => {
  const scratch = await mkdtemp(join(tmpdir(), "antigravity-retry-"));
  try {
    const stateFile = join(scratch, "attempts.txt");
    const fakeAgy = join(scratch, "fake-agy.mjs");
    const script = [
      `import { existsSync, readFileSync, writeFileSync } from "node:fs";`,
      `const args = process.argv.slice(2);`,
      `if (args[1] === "validate") process.exit(0);`,
      `const stateFile = ${JSON.stringify(stateFile)};`,
      `const count = existsSync(stateFile) ? Number(readFileSync(stateFile, "utf8")) + 1 : 1;`,
      `writeFileSync(stateFile, String(count));`,
      `if (count < 3) {`,
      `  process.stderr.write("rename failed: EPERM: operation not permitted\\n");`,
      `  process.exit(1);`,
      `}`,
    ].join("\n");
    await writeFile(fakeAgy, script, "utf8");

    const delays: number[] = [];
    installValidatedPackage(
      fakeAgy,
      scratch,
      false,
      (command, args) => { runWithCapturedStderr(process.execPath, [command, ...args]); },
      {
        platform: "win32",
        sleep: (ms) => { delays.push(ms); },
      },
    );
    assert.equal(await readFile(stateFile, "utf8"), "3");
    assert.deepEqual(delays, [250, 500]);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});


void test("explicit skills retain their selection boundary in the native envelope", async () => {
  const root = await mkdtemp(join(tmpdir(), "antigravity-explicit-"));
  try {
    const skill = join(root, "skills", "release");
    await mkdir(skill, { recursive: true });
    await writeFile(join(skill, "SKILL.md"), "---\nname: release\ndescription: Release when requested\ninvocation: explicit\n---\nRelease.\n");
    const loaded = await loadCanonicalComposition(root, await discoverResourceFiles(root));
    assert.ok(loaded.composition);
    const plan = createProjectionPlan(loaded.composition, "antigravity", join(root, "output"));
    const frontmatter = plan.resources[0].skillMetadata?.frontmatter;
    assert.ok(frontmatter);
    assert.equal(frontmatter["disable-model-invocation"], true);
    assert.equal(frontmatter["disable-slash-command"], false);
    assert.equal(plan.resources[0].exposure, "public");
  } finally { await rm(root, { recursive: true, force: true }); }
});

void test("agent and rule display names cannot change their projected file addresses", async () => {
  const root = await mkdtemp(join(tmpdir(), "antigravity-addresses-"));
  try {
    await mkdir(join(root, "agents"));
    await mkdir(join(root, "instructions"));
    await writeFile(join(root, "agents", "helper.agent.md"), "---\nname: Team helper\ndescription: Help investigate\n---\nHelp.\n");
    await writeFile(join(root, "instructions", "guidance.instructions.md"), "---\nname: ../../escaped\ndescription: Persistent guidance\nmetadata:\n  wycats.context: persistent\n---\n[Helper](../agents/helper.agent.md \"composition:reference\")\n");
    const loaded = await loadCanonicalComposition(root, await discoverResourceFiles(root));
    assert.ok(loaded.composition);
    const plan = createProjectionPlan(loaded.composition, "antigravity", join(root, "output"));
    const helper = plan.resources.find(({ resource }) => resource.kind === "agent");
    const rule = plan.resources.find(({ resource }) => resource.persistentContext);
    assert.ok(helper);
    assert.ok(rule);
    assert.equal(helper.pluginPath, "./agents/helper.md");
    assert.equal(rule.pluginPath, "./rules/guidance.md");
    const content = projectCompositionLinks(await readFile(rule.resource.sourcePath, "utf8"), rule.resource.sourcePath,
      rule.outputPath, loaded.composition, plan.outputBySourcePath);
    const links = parseCompositionLinks(content).links;
    assert.equal(links.length, 1);
    assert.equal(resolve(dirname(rule.outputPath), links[0].destination), helper.outputPath);
  } finally { await rm(root, { recursive: true, force: true }); }
});

void test("configured native model tiers reach generated agent definitions", async () => {
  const root = await mkdtemp(join(tmpdir(), "antigravity-models-"));
  try {
    const config = JSON.parse(await readFile(join(ROOT, "config.antigravity.example.json"), "utf8")) as {
      models: Record<string, string | null>;
    };
    config.models = { fast: "pro", balanced: "flash", auxiliary: "flash_lite" };
    const configPath = join(root, "config.json");
    await writeFile(configPath, JSON.stringify(config));
    const output = join(root, "output");
    await exec(process.execPath, [join(ROOT, "scripts/build.ts"), "--config", configPath, "--output", output], { cwd: ROOT });
    for (const [name, tier] of [["recon", "pro"], ["recon-worker", "pro"], ["editorial-reader", "flash_lite"], ["rfc-author", "pro"]]) {
      assert.equal(parseResourceFrontmatter(await readFile(join(output, "agents", `${name}.md`), "utf8")).data.model, tier);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

void test("Antigravity rejects colliding nested agents and rules before output cleanup", async () => {
  for (const section of ["agents", "instructions"]) {
    for (const secondBasename of ["helper", "Helper"]) {
      const root = await mkdtemp(join(tmpdir(), "antigravity-collision-"));
      try {
        const suffix = section === "agents" ? ".agent.md" : ".instructions.md";
        for (const [team, name] of [["team-a", "helper"], ["team-b", secondBasename]]) {
          const folder = join(root, section, team);
          await mkdir(folder, { recursive: true });
          await writeFile(join(folder, `${name}${suffix}`), `---\nname: ${team}-helper\ndescription: Help ${team}\n${section === "instructions" ? "metadata:\n  wycats.context: persistent\n" : ""}---\nGuidance for ${team}.\n`);
        }
        const loaded = await loadCanonicalComposition(root, await discoverResourceFiles(root));
        assert.ok(loaded.composition);
        const composition = loaded.composition;
        assert.equal(composition.resources.length, 2);
        const output = join(root, "output");
        await mkdir(output);
        const sentinel = join(output, "previous.md");
        await writeFile(sentinel, "previous build");
        // Planning is the build's preflight, before prepareProjectionOutput.
        assert.throws(() => createProjectionPlan(composition, "antigravity", output), (error: unknown) => {
          assert.ok(error instanceof Error);
          assert.match(error.message, /Antigravity destination collision/);
          assert.ok(error.message.includes(`${section}/team-a/helper${suffix}`));
          assert.ok(error.message.includes(`${section}/team-b/${secondBasename}${suffix}`));
          return true;
        });
        assert.equal(await readFile(sentinel, "utf8"), "previous build");
      } finally { await rm(root, { recursive: true, force: true }); }
    }
  }
});
