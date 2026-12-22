import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { parseResourceFrontmatter, serializeResourceFrontmatter } from "./resource-frontmatter.ts";
import { parseCompositionLinks, projectCompositionLinks, type CanonicalComposition } from "./resource-composition.ts";
import type { ProjectedResource, ProjectionPlan } from "./projection-plan.ts";

export type PersistentInstructionChunk = string | { packagePath: string };
export type PersistentInstructionDocument = PersistentInstructionChunk[];

/** Persistent prose follows the same link projection as lazily loaded resources.
 * Split destinations from text so the installed root is resolved at delivery time. */
export async function writePersistentContext(
  outDir: string, plan: ProjectionPlan, composition: CanonicalComposition,
): Promise<void> {
  const persistent = plan.persistentInstructions;
  if (!persistent) return;

  if (persistent.delivery === "native-rules") {
    for (const { resource, outputPath } of persistent.resources) {
      const projected = projectCompositionLinks(await readFile(resource.sourcePath, "utf8"),
        resource.sourcePath, outputPath, composition, plan.outputBySourcePath);
      await mkdir(dirname(outputPath), { recursive: true });
      await writeFile(outputPath, serializeResourceFrontmatter({ trigger: "always_on" },
        parseResourceFrontmatter(projected).body));
    }
    return;
  }

  const documents = await prepareInstructionDocuments(outDir, persistent.resources, composition, plan.outputBySourcePath);
  await writeInstructionPayload(outDir, documents);
  if (persistent.delivery === "claude-project-import") {
    await writeClaudeSetupCommand(outDir);
  }
}

async function prepareInstructionDocuments(
  packageRoot: string,
  resources: ProjectedResource[],
  composition: CanonicalComposition,
  destinations: ReadonlyMap<string, string>,
): Promise<PersistentInstructionDocument[]> {
  const documents: PersistentInstructionDocument[] = [];

  for (const { resource, outputPath } of resources) {
    const source = await readFile(resource.sourcePath, "utf8");
    const projected = projectCompositionLinks(source, resource.sourcePath, outputPath, composition, destinations);
    const { body } = parseResourceFrontmatter(projected);

    documents.push(encodeInstruction(body, outputPath, packageRoot));
  }

  return documents;
}

async function writeInstructionPayload(packageRoot: string, documents: PersistentInstructionDocument[]): Promise<void> {
  const runtimeDir = join(packageRoot, "scripts");
  await mkdir(runtimeDir, { recursive: true });
  await writeFile(join(runtimeDir, "persistent-context.json"), JSON.stringify(documents) + "\n");
}

/** This entry point belongs to Claude delivery, independent of the prose it installs. */
async function writeClaudeSetupCommand(packageRoot: string): Promise<void> {
  const directory = join(packageRoot, "skills", "setup-guidance");
  await mkdir(directory, { recursive: true });
  await cp(new URL("./runtime/claude-setup-guidance.md", import.meta.url), join(directory, "SKILL.md"));
}

/** Preserve prose byte-for-byte while deferring link addresses until delivery. */
function encodeInstruction(body: string, outputPath: string, packageRoot: string): PersistentInstructionDocument {
  const parts: PersistentInstructionDocument = [];
  let cursor = 0;

  for (const link of parseCompositionLinks(body).links) {
    const destination = resolve(dirname(outputPath), link.destination);
    const packagePath = relative(packageRoot, destination).replaceAll("\\", "/");

    // Parser offsets exclude existing angle brackets. Preserve them, adding a
    // pair only for bare destinations so installation paths can contain spaces.
    const angleDelimited = body[link.destinationStart - 1] === "<";
    parts.push(body.slice(cursor, link.destinationStart) + (angleDelimited ? "" : "<"),
      { packagePath }, angleDelimited ? "" : ">");
    cursor = link.destinationEnd;
  }

  parts.push(body.slice(cursor));
  return parts;
}
