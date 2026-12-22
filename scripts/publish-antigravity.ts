/** Publish the generated Antigravity plugin at the root of the antigravity-plugin branch. */
import { access, cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

import { formatAntigravityReadme } from "./antigravity-projection.ts";
import { gitOutput, publishGeneratedOutput } from "./publish-generated.ts";

export const ANTIGRAVITY_PUBLICATION_BRANCH = "antigravity-plugin";
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const REQUIRED_PATHS = [
  "plugin.json",
  "hooks.json",
  "mcp_config.json",
  "agents",
  "rules",
  "skills",
  "composition-index.json",
  "context-delivery.json",
  "projection-capabilities.json",
  "projection-resources.json",
] as const;

interface AntigravityManifest {
  name?: string;
  version?: string;
  description?: string;
  displayName?: string;
}

export interface PublishAntigravityOptions {
  sourceCommit?: string;
}

/** Accepts a built package; tests publish exclusively to disposable local remotes. */
export async function publishAntigravityOutput(
  output: string,
  remote: string,
  options?: PublishAntigravityOptions,
): Promise<string> {
  const manifest = JSON.parse(await readFile(join(output, "plugin.json"), "utf8")) as AntigravityManifest;
  const { name, version, description } = manifest;
  if (!name || !version || !description) {
    throw new Error("Antigravity publication requires a generated plugin.json manifest");
  }
  const displayName = manifest.displayName ?? name;
  for (const path of REQUIRED_PATHS) {
    await access(join(output, path));
  }
  JSON.parse(await readFile(join(output, "hooks.json"), "utf8"));
  JSON.parse(await readFile(join(output, "mcp_config.json"), "utf8"));
  const sourceCommit = options?.sourceCommit?.trim() || undefined;
  const message = sourceCommit
    ? `Update Antigravity plugin (${version} @ ${sourceCommit})`
    : `Update Antigravity plugin (${version})`;

  return publishGeneratedOutput({
    remote,
    branch: ANTIGRAVITY_PUBLICATION_BRANCH,
    message,
    prepare: async (stage) => {
      await cp(output, stage, { recursive: true });
      await writeFile(
        join(stage, "README.md"),
        formatAntigravityReadme({
          displayName,
          publishedBranch: ANTIGRAVITY_PUBLICATION_BRANCH,
          sourceCommit,
        }),
      );
      for (const path of REQUIRED_PATHS) {
        await access(join(stage, path));
      }
      const stagedManifest = JSON.parse(await readFile(join(stage, "plugin.json"), "utf8")) as AntigravityManifest;
      if (
        stagedManifest.name !== name ||
        stagedManifest.version !== version ||
        stagedManifest.description !== description
      ) {
        throw new Error("Antigravity package changed while staging");
      }
    },
  });
}

async function main(): Promise<void> {
  if (process.argv.length > 2) {
    throw new Error(`Usage: pnpm publish-antigravity (publishes to origin/${ANTIGRAVITY_PUBLICATION_BRANCH})`);
  }
  const stage = await mkdtemp(join(tmpdir(), "wycats-antigravity-build-"));
  try {
    const output = join(stage, "package");
    execFileSync(
      process.execPath,
      ["scripts/build.ts", "--config", "config.antigravity.example.json", "--output", output],
      { cwd: ROOT, stdio: "inherit" },
    );
    const remote = gitOutput(ROOT, ["remote", "get-url", "origin"]);
    const sourceCommit = gitOutput(ROOT, ["rev-parse", "--short", "HEAD"]);
    const head = await publishAntigravityOutput(output, remote, { sourceCommit });
    console.log(`\nPublished Antigravity plugin to ${ANTIGRAVITY_PUBLICATION_BRANCH}: ${head}`);
    console.log("\nInstall or update on any machine:");
    console.log(`  agy plugin install https://github.com/wycats/ai-plugin/tree/${ANTIGRAVITY_PUBLICATION_BRANCH}`);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error("Antigravity publication failed:", error);
    process.exitCode = 1;
  });
}
