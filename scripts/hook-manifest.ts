import { z } from "zod";

const subcommandMessage = "subcommand must be a portable wycats-plugin hook name using lowercase letters, digits, and hyphens";

// Subcommands become shell arguments in host hook manifests. Restrict their
// spelling so quoting or shell expansion cannot change what gets executed.
const hookSubcommandSchema = z.string({ error: subcommandMessage })
  .regex(/^[a-z0-9][a-z0-9-]*$/, subcommandMessage);

const nonemptyString = z.string().regex(/\S/, "Expected a non-empty string");

export const hookManifestSchema = z.object({
  type: z.enum(["policy", "observer", "side-effect"]),
  name: nonemptyString,
  events: z.array(nonemptyString).min(1),
  tool: z.string().optional(),
  subcommand: hookSubcommandSchema,
  timeout: z.number().optional(),
});

export type HookManifest = z.infer<typeof hookManifestSchema>;

export function parseHookManifest(value: unknown): HookManifest {
  const result = hookManifestSchema.safeParse(value);
  if (!result.success) {
    throw new Error(`Invalid hook manifest:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export function validateHookSubcommand(subcommand: unknown): asserts subcommand is string {
  hookSubcommandSchema.parse(subcommand);
}
