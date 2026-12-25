import assert from "node:assert/strict";
import { exec as execShell, execFile, execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import test from "node:test";
import { discoverResourceFiles } from "./resource-discovery.ts";
import { loadCanonicalComposition, parseCompositionLinks, projectCompositionLinks } from "./resource-composition.ts";
import { parseResourceFrontmatter } from "./resource-frontmatter.ts";
import { parseCanonicalResource } from "./resource-source.ts";
import { createProjectionPlan } from "./projection-plan.ts";
import { writePersistentContext } from "./persistent-context.ts";

const exec = promisify(execFile);
const shell = promisify(execShell);
const ROOT = resolve(import.meta.dirname, "..");

let cachedBinary: string | undefined;

function wycatsPluginBin(): string {
  if (cachedBinary) return cachedBinary;
  const output = execFileSync(
    "cargo",
    ["build", "--bin", "wycats-plugin", "--locked", "--message-format=json"],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  for (const line of output.split("\n")) {
    if (!line.trim()) continue;
    const message = JSON.parse(line) as { reason?: string; target?: { name?: string }; executable?: string | null };
    if (message.reason === "compiler-artifact" && message.target?.name === "wycats-plugin" && message.executable) {
      cachedBinary = message.executable;
      return cachedBinary;
    }
  }
  throw new Error("cargo build did not report a wycats-plugin executable");
}

function envWithBinary(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const binDir = dirname(wycatsPluginBin());
  const pathKey = Object.keys(process.env).find(key => key.toLowerCase() === "path") ?? "PATH";
  const currentPath = process.env[pathKey] ?? "";
  return {
    ...process.env,
    [pathKey]: currentPath ? `${binDir}${delimiter}${currentPath}` : binDir,
    ...extra,
  };
}

void test("persistent context is explicit and cannot also have file-scoped activation", () => {
  const resource = { section: "instructions" as const, sourcePath: "/source/instructions/test.instructions.md", pluginPath: "./instructions/test.instructions.md" };
  const parse = (fields: string) => parseCanonicalResource(resource, `---\ndescription: Test\n${fields}\n---\nBody.\n`);
  assert.equal(parse('metadata:\n  wycats.context: persistent').persistentContext, true);
  assert.equal(parse('applyTo: "**"').persistentContext, undefined);
  for (const fields of ["metadata: []", "metadata: false", "metadata:\n  wycats.context: true", "metadata:\n  wycats.context: sometimes", 'metadata:\n  wycats.context: persistent\napplyTo: "**"']) {
    assert.throws(() => parse(fields));
  }
});

for (const target of ["codex", "claude-code", "vscode"]) {
  void test(`${target} delivers the complete story with working links after package relocation`, async () => {
    const bin = wycatsPluginBin();
    // Windows temp paths may use 8.3 aliases. Give child processes the same
    // resolved root that the expected Markdown destinations use.
    const temporary = await realpath(await mkdtemp(join(tmpdir(), "persistent-context-")));
    try {
      const built = join(temporary, "built");
      await exec(process.execPath, [join(ROOT, "scripts/build.ts"), "--config",
        join(ROOT, target === "vscode" ? "config.example.json" : `config.${target}.example.json`), "--output", built]);
      const installPath = join(temporary, "installed plugin (relocated)");
      await cp(built, installPath, { recursive: true });
      const installed = await realpath(installPath);
      await rm(built, { recursive: true });
      const hooksPath = target === "vscode" ? "com.github.copilot/hooks/hooks.json" : "hooks/hooks.json";
      const hooks = JSON.parse(await readFile(join(installed, hooksPath), "utf8")) as {
        hooks: Record<string, Array<{
          command?: string;
          matcher?: string;
          hooks?: Array<{ command: string; statusMessage?: string; additionalContextLimit?: number }>;
        }> | undefined>;
      };
      const entry = (hooks.hooks.SessionStart ?? []).find(entry => (entry.command ?? entry.hooks?.[0]?.command)?.includes("wycats-plugin session-start"));
      if (target === "claude-code") assert.equal(entry, undefined);
      else assert.ok(entry);
      if (target === "codex") {
        assert.ok(entry);
        const handler = entry.hooks?.[0];
        assert.ok(handler);
        assert.equal(handler.statusMessage, "Load Building together guidance");
        assert.equal(handler.additionalContextLimit, 24000);
        const lifecycle = new RegExp(entry.matcher ?? ".*");
        for (const source of ["startup", "clear", "compact"]) assert.ok(lifecycle.test(source));
        for (const source of ["resume", "fork"]) assert.equal(lifecycle.test(source), false);
        // Adding context support does not enable the other hosts' policy hooks in Codex.
        assert.deepEqual(Object.keys(hooks.hooks), ["SessionStart"]);
      } else assert.ok((hooks.hooks.PreToolUse?.length ?? 0) > 0);

      let context: string;
      if (target === "codex") {
        const { stdout } = await shell(entry?.hooks?.[0].command ?? "", { cwd: tmpdir(), env: envWithBinary({ PLUGIN_ROOT: installed }) });
        const output = JSON.parse(stdout) as { hookSpecificOutput: { hookEventName: string; additionalContext: string } };
        assert.equal(output.hookSpecificOutput.hookEventName, "SessionStart");
        context = output.hookSpecificOutput.additionalContext;
      } else if (target === "vscode") {
        assert.ok(entry?.command);
        const expanded = entry.command.replaceAll("${PLUGIN_ROOT}", installed);
        const { stdout } = await shell(expanded, { cwd: tmpdir(), env: envWithBinary() });
        const output = JSON.parse(stdout) as { hookSpecificOutput: { hookEventName: string; additionalContext: string } };
        assert.equal(output.hookSpecificOutput.hookEventName, "SessionStart");
        context = output.hookSpecificOutput.additionalContext;
      } else {
        const previewProject = join(temporary, "render preview");
        await mkdir(previewProject);
        await exec(bin, ["claude-guidance", "install", "--project", previewProject, "--plugin-root", installed], { cwd: tmpdir() });
        context = await readFile(join(previewProject, ".claude/wycats/persistent-instructions.md"), "utf8");
      }

      const canonical = await loadCanonicalComposition(ROOT, await discoverResourceFiles(ROOT));
      assert.ok(canonical.composition);
      const persistentResources = canonical.composition.resources.filter(resource => resource.persistentContext);
      assert.ok(persistentResources.length >= 2);
      const resourceMap = JSON.parse(await readFile(join(installed, "projection-resources.json"), "utf8")) as {
        resources: Array<{ canonicalSource: string; generatedSource: string }>;
      };
      const destinations = new Map(resourceMap.resources.map(entry => [resolve(ROOT, entry.canonicalSource), resolve(installed, entry.generatedSource)]));
      // Reconstruct the expected prose directly from canonical link identities,
      // independently of the loader's generated chunks.
      const expectedBodies: string[] = [];
      const rawBodies = new Map<string, string>();
      for (const resource of persistentResources) {
        const source = parseResourceFrontmatter(await readFile(resource.sourcePath, "utf8")).body;
        rawBodies.set(resource.name, source);
        let rewritten = source;
        for (const link of parseCompositionLinks(source).links.reverse()) {
          const destination = destinations.get(resolve(dirname(resource.sourcePath), link.destination));
          assert.ok(destination);
          await readFile(destination);
          const angleDelimited = source[link.destinationStart - 1] === "<";
          const start = link.destinationStart - (angleDelimited ? 1 : 0);
          const end = link.destinationEnd + (angleDelimited ? 1 : 0);
          rewritten = rewritten.slice(0, start) + `<${destination.replaceAll("\\", "/")}>` + rewritten.slice(end);
        }
        expectedBodies.push(rewritten);
      }
      const expected = expectedBodies.join("\n\n");
      assert.equal(context, expected);
      if (target === "claude-code") {
        const setupCommand = await readFile(join(installed, "skills/setup-guidance/SKILL.md"), "utf8");
        assert.equal(parseResourceFrontmatter(setupCommand).data["disable-model-invocation"], true);
        assert.ok(setupCommand.includes("wycats-plugin claude-guidance"));
        await verifyRecovery(bin, installed, temporary, expected);
        const project = join(temporary, "user project");
        await mkdir(project);
        const claudePath = join(project, "CLAUDE.md");
        const prosePath = join(project, ".claude/wycats/persistent-instructions.md");
        const statePath = join(project, ".claude/wycats/installation.json");
        const original = "# Project instructions\n\nPreserve this exact text, including its missing final newline.";
        await writeFile(claudePath, original);
        const command = (action: string, args: string[] = [], plugin = installed, destination = project) =>
          exec(bin, ["claude-guidance", action, "--project", destination, "--plugin-root", plugin, ...args]);
        await command("install", ["--dry-run"]);
        assert.equal(await readFile(claudePath, "utf8"), original);
        await assert.rejects(readFile(prosePath), { code: "ENOENT" });
        await command("install");
        assert.equal(await readFile(prosePath, "utf8"), expected);
        const withImport = await readFile(claudePath, "utf8");
        assert.ok(withImport.startsWith(original));
        assert.equal(withImport.split("@.claude/wycats/persistent-instructions.md").length, 2);
        await command("install");
        assert.equal(await readFile(claudePath, "utf8"), withImport);

        // A damaged record must not authorize writes. In particular, an arbitrary
        // importBlock could otherwise cause removal to erase user instructions.
        const savedRecord = await readFile(statePath, "utf8");
        const record = JSON.parse(savedRecord) as Record<string, unknown>;
        for (const [field, value, detail] of [
          ["version", 2, "version"],
          ["createdClaudeMd", "true", "expected a boolean"],
          ["contentHash", "invalid", "contentHash"],
          ["importBlock", original, "importBlock"],
        ] as const) {
          const damagedRecord = JSON.stringify({ ...record, [field]: value });
          await writeFile(statePath, damagedRecord);

          for (const action of ["install", "remove"]) {
            await assert.rejects(command(action), new RegExp(`Invalid wycats installation record:[\\s\\S]*${detail}`));
            assert.equal(await readFile(claudePath, "utf8"), withImport);
            assert.equal(await readFile(prosePath, "utf8"), expected);
            assert.equal(await readFile(statePath, "utf8"), damagedRecord);
          }
        }
        await writeFile(statePath, savedRecord);

        // A new installation refreshes destinations while leaving the import
        // and subsequent user edits untouched.
        const moved = join(temporary, "updated plugin");
        await cp(installed, moved, { recursive: true });
        const userAddition = "\nA later instruction from the user.\n";
        await writeFile(claudePath, withImport + userAddition);
        await command("install", [], moved);
        assert.equal(await readFile(claudePath, "utf8"), withImport + userAddition);
        const refreshed = expected.replaceAll(installed.replaceAll("\\", "/"), (await realpath(moved)).replaceAll("\\", "/"));
        assert.equal(await readFile(prosePath, "utf8"), refreshed);

        // An edited export or import must never be silently replaced or removed.
        await writeFile(prosePath, refreshed + "A local edit.");
        await assert.rejects(command("install"), /Generated guidance was changed/);
        await assert.rejects(command("remove"), /Generated guidance was changed/);
        assert.equal(await readFile(claudePath, "utf8"), withImport + userAddition);
        await writeFile(prosePath, refreshed);
        await writeFile(claudePath, (withImport + userAddition).replace("@.claude/", "@changed/"));
        await assert.rejects(command("install"), /managed import was changed/);
        await assert.rejects(command("remove"), /managed import was changed/);
        await writeFile(claudePath, withImport + userAddition);
        await command("remove", ["--dry-run"]);
        assert.equal(await readFile(prosePath, "utf8"), refreshed);
        await command("remove");
        assert.equal(await readFile(claudePath, "utf8"), original + userAddition);
        await assert.rejects(readFile(prosePath), { code: "ENOENT" });
        await assert.rejects(readFile(statePath), { code: "ENOENT" });
        await command("remove");

        // Fresh projects return to their original state; unrelated files survive.
        const fresh = join(temporary, "fresh project");
        await mkdir(fresh);
        await command("install", [], installed, fresh);
        const unrelated = join(fresh, ".claude/wycats/user-note.md");
        await writeFile(unrelated, "Keep me");
        await command("remove", [], installed, fresh);
        await assert.rejects(readFile(join(fresh, "CLAUDE.md")), { code: "ENOENT" });
        assert.equal(await readFile(unrelated, "utf8"), "Keep me");
        // Refuse unowned files and symlinks rather than adopting their contents.
        await writeFile(prosePath, "Unowned prose");
        await assert.rejects(command("install"), /no installation record/);
        assert.equal(await readFile(prosePath, "utf8"), "Unowned prose");
        await rm(prosePath);
        await symlink(claudePath, join(fresh, "CLAUDE.md"));
        await assert.rejects(command("install", [], installed, fresh), /ordinary file/);
        assert.equal(await readFile(claudePath, "utf8"), original + userAddition);
        await assert.rejects(exec(bin, ["claude-guidance", "install", "--plugin-root", installed]), /--project/);
      }
      const storySource = rawBodies.get("building-together");
      assert.ok(storySource);
      assert.ok(context.includes(storySource.slice(storySource.indexOf("## Further reading"))));
      assert.equal(context.includes(ROOT), false);
      assert.equal(context.includes("composition:load"), false);
      for (const resource of persistentResources) {
        const projectedPath = destinations.get(resource.sourcePath);
        assert.ok(projectedPath);
        assert.equal(await readFile(projectedPath, "utf8"), projectCompositionLinks(
          await readFile(resource.sourcePath, "utf8"), resource.sourcePath, projectedPath, canonical.composition, destinations));
      }
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  });
}

for (const target of ["codex", "vscode", "claude-code"] as const) {
  void test(`${target} preserves angle-delimited and bare composition links after relocation`, async () => {
    const bin = wycatsPluginBin();
    const temporary = await realpath(await mkdtemp(join(tmpdir(), "persistent-link-delimiters-")));
    try {
      const source = join(temporary, "source");
      await mkdir(join(source, "instructions"), { recursive: true });
      await mkdir(join(source, "skills/target"), { recursive: true });
      const skillSource = join(source, "skills/target/SKILL.md");
      const skill = "---\nname: target\ndescription: Fixture target\n---\nTarget body.\n";
      await writeFile(skillSource, skill);
      const prose = (destination: string, bareDestination = destination) =>
        `Read [angle](<${destination}> "composition:reference"), ` +
        `[bare](${bareDestination} 'composition:reference'), and ` +
        `[load](  <${destination}>  "composition:load" ).\n` +
        "Keep [ordinary](../README.md) and `literal <text>` unchanged.\n";
      await writeFile(join(source, "instructions/links.instructions.md"),
        "---\ndescription: Link fixture\nmetadata:\n  wycats.context: persistent\n---\n" +
        prose("../skills/target/SKILL.md"));
      const { composition, diagnostics } = await loadCanonicalComposition(source, await discoverResourceFiles(source));
      assert.deepEqual(diagnostics, []);
      assert.ok(composition);
      const built = join(temporary, "built");
      const plan = createProjectionPlan(composition, target, built);
      await writePersistentContext(built, plan, composition);
      const skillOutput = plan.outputBySourcePath.get(skillSource);
      assert.ok(skillOutput);
      await mkdir(dirname(skillOutput), { recursive: true });
      await writeFile(skillOutput, skill);

      const installed = join(temporary, "installed plugin (relocated)");
      await cp(built, installed, { recursive: true });
      await rm(built, { recursive: true });
      const destination = skillOutput.replace(built, installed).replaceAll("\\", "/");
      const expected = prose(destination, `<${destination}>`);
      let delivered: string;
      if (target === "claude-code") {
        const project = join(temporary, "project");
        await mkdir(project);
        await exec(bin, ["claude-guidance", "install", "--project", project, "--plugin-root", installed]);
        delivered = await readFile(join(project, ".claude/wycats/persistent-instructions.md"), "utf8");
      } else {
        const { stdout } = await exec(bin, ["session-start", "--plugin-root", installed]);
        const result = JSON.parse(stdout) as { hookSpecificOutput: { additionalContext: string } };
        delivered = result.hookSpecificOutput.additionalContext;
      }
      assert.equal(delivered, expected);
      assert.equal(await readFile(destination, "utf8"), skill);
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  });
}

void test("persistent delivery collects multiple instruction resources without a story-specific source", async () => {
  const bin = wycatsPluginBin();
  const temporary = await realpath(await mkdtemp(join(tmpdir(), "persistent-instructions-")));
  try {
    const source = join(temporary, "source");
    await mkdir(join(source, "instructions"), { recursive: true });
    const bodies = ["# Collaboration\n\nKeep shared decisions visible.\n", "# Investigation\n\nCheck the evidence.\n"];
    for (const [index, body] of bodies.entries()) {
      await writeFile(join(source, `instructions/${String(index)}.instructions.md`),
        `---\ndescription: Fixture ${String(index)}\nmetadata:\n  wycats.context: persistent\n---\n${body}`);
    }
    await writeFile(join(source, "instructions/scoped.instructions.md"),
      '---\ndescription: Scoped fixture\napplyTo: "**/*.ts"\n---\nOnly while editing TypeScript.\n');
    const { composition } = await loadCanonicalComposition(source, await discoverResourceFiles(source));
    assert.ok(composition);
    const expected = bodies.join("\n\n");
    for (const target of ["codex", "vscode", "claude-code"] as const) {
      const output = join(temporary, target);
      const plan = createProjectionPlan(composition, target, output);
      await writePersistentContext(output, plan, composition);
      const project = join(temporary, "project");
      if (target === "claude-code") await mkdir(project);
      const deliver = async (): Promise<string> => {
        if (target === "claude-code") {
          await exec(bin, ["claude-guidance", "install", "--project", project, "--plugin-root", output]);
          return readFile(join(project, ".claude/wycats/persistent-instructions.md"), "utf8");
        }
        const { stdout } = await exec(bin, ["session-start", "--plugin-root", output]);
        const result = JSON.parse(stdout) as { hookSpecificOutput: { additionalContext: string } };
        return result.hookSpecificOutput.additionalContext;
      };
      assert.equal(await deliver(), expected);

      // A package address is a filesystem path, even when its characters have
      // other meanings inside a URL. Preserve the complete destination.
      const packagePath = "references/topic #1%.md";
      await mkdir(join(output, "references"));
      await writeFile(join(output, packagePath), "Reference");
      await writeFile(join(output, "scripts/persistent-context.json"),
        JSON.stringify([["Read [this](<", { packagePath }, ">)."]]));
      assert.equal(await deliver(), `Read [this](<${join(await realpath(output), packagePath).replaceAll("\\", "/")}>).`);
      // The hook budget belongs to hook delivery. Rendering itself preserves
      // the complete prose even when it exceeds that particular transport.
      const large = "Instruction. ".repeat(5000);
      await writeFile(join(output, "scripts/persistent-context.json"), JSON.stringify([[large]]));
      if (target === "claude-code") assert.equal(await deliver(), large);
      else await assert.rejects(deliver(), /exceeds 48 KB/);
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

async function verifyRecovery(bin: string, plugin: string, temporary: string, expected: string): Promise<void> {
  const project = join(temporary, "recovery project");
  await mkdir(project);
  const directory = join(project, ".claude/wycats");
  const paths = {
    claude: join(project, "CLAUDE.md"),
    body: join(directory, "persistent-instructions.md"),
    record: join(directory, "installation.json"),
  };
  const pendingPath = join(directory, "pending.json");
  const command = (action: string, ...args: string[]) => exec(bin,
    ["claude-guidance", action, "--project", project, "--plugin-root", plugin, ...args]);
  const original = "Keep these project instructions.\n";
  await writeFile(paths.claude, original);
  await command("install");
  const installed = {
    claude: await readFile(paths.claude, "utf8"),
    body: await readFile(paths.body, "utf8"),
    record: await readFile(paths.record, "utf8"),
  };
  const absent = { claude: original, body: null, record: null };
  const { stdout } = await exec(process.execPath, ["-e", "console.log(process.pid)"]);
  const exitedPid = Number(stdout.trim());
  type Snapshot = { claude: string | null; body: string | null; record: string | null };
  const keys = ["body", "claude", "record"] as const;
  const restore = async (snapshot: Snapshot) => {
    for (const key of keys) {
      const text = snapshot[key];
      if (text === null) await rm(paths[key], { force: true });
      else await writeFile(paths[key], text);
    }
  };

  // Exercise every completed-file boundary in both directions, using actual
  // installed bytes rather than inventing a second installation format.
  for (const action of ["install", "remove"]) {
    const before = action === "install" ? absent : installed;
    const after = action === "install" ? installed : absent;
    for (let completed = 0; completed <= keys.length; completed++) {
      const partial: Snapshot = { ...before };
      for (const key of keys.slice(0, completed)) partial[key] = after[key];
      await restore(partial);
      await writeFile(pendingPath, JSON.stringify({ version: 1, pid: exitedPid, before, after }));
      await assert.rejects(command(action, "--dry-run"), /interrupted operation/);
      await command(action);
      for (const key of keys) {
        if (after[key] === null) await assert.rejects(readFile(paths[key]), { code: "ENOENT" });
        else assert.equal(await readFile(paths[key], "utf8"), after[key]);
      }
      await assert.rejects(readFile(pendingPath), { code: "ENOENT" });
    }
  }

  await restore(installed);
  const pending = { version: 1, pid: exitedPid, before: installed, after: absent };
  await writeFile(pendingPath, JSON.stringify(pending));
  await writeFile(paths.claude, installed.claude + "A concurrent edit.\n");
  await assert.rejects(command("remove"), /Changed during an interrupted operation/);
  assert.equal(await readFile(paths.body, "utf8"), expected);
  assert.equal(await readFile(paths.claude, "utf8"), installed.claude + "A concurrent edit.\n");
  await restore(installed);
  await writeFile(pendingPath, JSON.stringify({ ...pending, pid: process.pid }));
  await assert.rejects(command("remove"), /still be running/);
  await rm(pendingPath);

  const editedBody = expected + "A local guidance edit.\n";
  const editedClaude = installed.claude.replace("@.claude/wycats/", "@changed/") + "A later project instruction.\n";
  await writeFile(paths.body, editedBody);
  await writeFile(paths.claude, editedClaude);
  await command("repair", "--dry-run");
  assert.equal(await readFile(paths.body, "utf8"), editedBody);
  await assert.rejects(readFile(join(directory, "recovery")), { code: "ENOENT" });
  await command("repair");
  const backups = await readdir(join(directory, "recovery"));
  assert.equal(backups.length, 1);
  const backup = join(directory, "recovery", backups[0]);
  assert.equal(await readFile(join(backup, "CLAUDE.md"), "utf8"), editedClaude);
  assert.equal(await readFile(join(backup, "persistent-instructions.md"), "utf8"), editedBody);
  assert.equal(await readFile(paths.body, "utf8"), expected);
  assert.ok((await readFile(paths.claude, "utf8")).endsWith("A later project instruction.\n"));
  await command("install");

  // Ambiguous marker boundaries need the user's interpretation, even for repair.
  const repaired = await readFile(paths.claude, "utf8");
  await writeFile(paths.claude, repaired + "<!-- wycats:persistent-instructions -->");
  await assert.rejects(command("repair"), /markers are incomplete, duplicated/);
  assert.equal((await readdir(join(directory, "recovery"))).length, 1);
  await writeFile(paths.claude, repaired);
  await command("remove");
  assert.equal(await readFile(join(backup, "persistent-instructions.md"), "utf8"), editedBody);
}
