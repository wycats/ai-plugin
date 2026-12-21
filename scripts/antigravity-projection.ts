import { writeFile } from "node:fs/promises";
import { join } from "node:path";

const MODEL_TIERS = new Set(["inherit", "flash_lite", "flash", "pro"]);

/** Antigravity selects model tiers, not the provider IDs accepted by Copilot. */
export function validateAntigravityModels(models: Record<string, string | null | undefined>): void {
  for (const [role, value] of Object.entries(models)) {
    if (value != null && !MODEL_TIERS.has(value)) {
      throw new Error(`Antigravity model role '${role}' must use inherit, flash_lite, flash, pro, or null; received '${value}'`);
    }
  }
}

export function antigravityAgentMetadata(data: Record<string, unknown>) {
  return {
    mainAgent: data["user-invocable"] !== false,
    subagent: true,
    // Keep command execution subject to the host sandbox and approval settings.
    commandExecutionPolicy: "sandbox",
  };
}

export interface AntigravityReadmeOptions {
  displayName: string;
  publishedBranch?: string;
  sourceCommit?: string;
}

export function formatAntigravityReadme(options: AntigravityReadmeOptions): string {
  const { displayName, publishedBranch, sourceCommit } = options;
  const sections: string[] = [
    `# ${displayName}`,
    "Generated from the canonical resources in [wycats/ai-plugin](https://github.com/wycats/ai-plugin) for Antigravity.",
  ];
  if (publishedBranch) {
    sections.push(
      `Install or update on macOS, Linux, or Windows:\n\n\`\`\`sh\nagy plugin install https://github.com/wycats/ai-plugin/tree/${publishedBranch}\n\`\`\``,
      `Include \`/tree/${publishedBranch}\` — the bare repository URL points at \`main\` and is not an installable Antigravity plugin.`,
    );
  } else {
    sections.push("Install or update with `agy plugin install <this-directory>`.");
  }
  sections.push(
    "Start a new Antigravity conversation to load updated skills, native agents, and always-on rules (reload Antigravity if `mcp_config.json` changed). This package includes skills, native agents, always-on rules, and MCP configuration. See `projection-capabilities.json` for qualified behavior and omissions.",
  );
  if (sourceCommit) {
    sections.push(`Built from \`main\` commit \`${sourceCommit}\`.`);
  }
  sections.push(
    publishedBranch
      ? "This branch is generated; edit canonical resources on `main`. Full guide: https://github.com/wycats/ai-plugin/blob/main/docs/antigravity.md"
      : "Source and update instructions: https://github.com/wycats/ai-plugin/blob/main/docs/antigravity.md",
  );
  return `${sections.join("\n\n")}\n`;
}

export async function writeAntigravityManifest(
  outDir: string,
  metadata: { name: string; version: string; description: string },
): Promise<void> {
  const displayName = "Building together";
  await writeFile(join(outDir, "plugin.json"), JSON.stringify({
    $schema: "https://antigravity.google/schemas/v1/plugin.json",
    ...metadata,
    displayName,
  }, null, 2) + "\n");
  await writeFile(join(outDir, "projection-capabilities.json"), JSON.stringify({
    schemaVersion: 1,
    target: "antigravity",
    persistentGuidance: "native always_on rules",
    activation: {
      mechanism: "model-directed progressive disclosure",
      explicitOnly: "disable-model-invocation",
      hiddenSkillVisibility: "not qualified; stances may appear as slash commands",
      automaticLinkedBodyPreloading: false,
    },
    agents: "native agents; mainAgent follows canonical user visibility; tools use configured mappings",
    mcp: "mcp_config.json (default glade-board server with GLADE_ORIGIN_HOST=antigravity)",
    omitted: [
      "authored policy and observer hooks (their event and tool envelopes require separate qualification)",
      "nonpersistent Copilot instructions",
    ],
    defaultToolMapping: {
      available: ["file reads and search", "file editing", "shell commands", "delegation", "inter-agent messages"],
      omitted: ["browser", "persistent memory", "Exo", "dedicated testing, tasks, and GitHub tools"],
      note: "Shell commands remain subject to host permissions. Users can extend config.antigravity.example.json mappings for their host.",
    },
    qualification: "Package validation and installed discovery do not establish model behavior or linked-body delivery.",
  }, null, 2) + "\n");
  await writeFile(join(outDir, "README.md"), formatAntigravityReadme({ displayName }));
}
