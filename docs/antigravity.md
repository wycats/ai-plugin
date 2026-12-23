# Antigravity

The Antigravity target builds the plugin's canonical skills, stances, agent
roles, and persistent guidance into one native plugin. It has its own runtime
adapter because Antigravity and Copilot load and execute agent resources
differently, even when they offer similar editing interfaces.

## Install and update

### From the published GitHub branch (no checkout required)

Every push to `main` publishes a self-contained Antigravity plugin snapshot to
the `antigravity-plugin` branch. Install or update on macOS, Linux, or Windows
with one command (no local checkout or build step required; requires `git` on
`PATH`, `wycats-plugin` on `PATH` for the bundled `publish-guard` hook, and
`glade-board` on `PATH` if using the bundled `glade-board` MCP server):

```sh
agy plugin install https://github.com/wycats/ai-plugin/tree/antigravity-plugin
```

Include `/tree/antigravity-plugin`: passing the bare repository URL
(`https://github.com/wycats/ai-plugin`) fetches canonical `main`, which fails
Antigravity plugin validation.

<!--
  Revalidate Antigravity reload behavior against:
  - https://antigravity.google/docs/customization-discovery/#when-changes-take-effect
  - https://antigravity.google/docs/mcp/
  - Antigravity's built-in `plugin` skill (`Step 4: Verify and hand back`)
-->
Antigravity stages the global installation under
`~/.gemini/config/plugins/wycats/` (on Windows,
`%USERPROFILE%\.gemini\config\plugins\wycats\`; the bundled CLI lives at
`%USERPROFILE%\.gemini\bin\agy.exe`). Antigravity rereads rules and skills before
each turn, so updates take effect on your next message without starting a new
conversation:

- In **Antigravity CLI**, run `/skills reload` to refresh the interactive
  slash-command list mid-session.
- If `mcp_config.json` changed, restart the server from **MCP Servers → ⋮ →
  Restart** (App) or `/mcp` → **Restart** (CLI).
- Only a brand-new plugin directory that hasn't been cached by the desktop UI
  yet (or a remote session) needs a UI refresh/restart or new conversation.

To verify an install or update:

- Inspect **Plugins → Installed** or run `agy plugin list --json` to confirm
  discovery and component names.
- Because `plugin.json` keeps `"version": "0.1.0"` across prose-only updates,
  check the `Built from main commit ...` line in
  `~/.gemini/config/plugins/wycats/README.md` to confirm which snapshot is
  installed.

**What is overwritten vs. not synced:**

- Re-running `agy plugin install` replaces `~/.gemini/config/plugins/wycats/`
  wholesale, overwriting any custom local-config build
  (`config.antigravity.local.json`) back to the published defaults.
- Machine-local customizations outside the plugin directory — such as user rules
  (`~/.gemini/config/rules/grill.md`), personal skills
  (`~/.gemini/config/skills/`), and external `glade-board` state
  (`targets.toml` / Board database) — are not synced by this branch.

**Windows note:** Direct `agy plugin install` replaces an existing installation
by renaming `%USERPROFILE%\.gemini\config\plugins\wycats\` aside. On Windows,
that rename fails with `Access is denied` (`EPERM`/`EACCES`) whenever
Antigravity Desktop/IDE or the shared `agy server` holds a handle to the folder.
Check `agy server status` for active turns first; once idle, run
`agy server stop` (and quit Antigravity if open), re-run
`agy plugin install ...`, then `agy server start`. The published branch also
ships `.gitattributes` (`* text=auto eol=lf`) so `git clone` preserves Unix
`LF` frontmatter on Windows even when `core.autocrlf=true` (Antigravity's `/`
slash-command menu ignores `SKILL.md` files checked out with `CRLF`).

### From a local checkout

When developing locally or using a custom model/tool config:

```sh
pnpm install:antigravity
```

This builds `out/antigravity/`, runs `agy plugin validate --strict`, and installs
it with `agy plugin install`. Repeat after local changes.

The installer checks `--agy`, then `ANTIGRAVITY_CLI`, then the bundled executable
in `~/.gemini/bin/`, and finally `agy` on PATH. Paths with spaces are supported.

```sh
pnpm build:antigravity                          # build only
pnpm install:antigravity --dry-run              # build and validate only
pnpm install:antigravity --agy /path/to/agy
pnpm install:antigravity --config config.antigravity.local.json
```

To customize the model or tool mappings, copy `config.antigravity.example.json`
to a local config. Model roles accept `inherit`, `flash_lite`, `flash`, `pro`, or
`null` for the host default. The setup wizard also offers Antigravity.

Updates remain explicit (re-run `agy plugin install ...` or
`pnpm install:antigravity`); Antigravity does not auto-poll GitHub branches in
the background.

## What differs from VS Code

Our `vscode` target configures Copilot. Antigravity uses a separate agent host:

| Resource | This repo's VS Code target | Antigravity target |
| --- | --- | --- |
| Skills | Shared `SKILL.md` format | Same prose and supporting files, with Antigravity activation metadata |
| Agent roles | Copilot names, tool IDs, and model strings | Native agents with `mainAgent`/`subagent`, model tiers, and explicit tool mappings |
| Building together | Generated SessionStart hook | Native `always_on` rule |
| MCP servers | Configured `mcpServers` (default `glade-board` with `GLADE_ORIGIN_HOST=vscode`) | `mcp_config.json` (default `glade-board` with `GLADE_ORIGIN_HOST=antigravity`) |
| Other instructions | Copilot instruction files | Omitted in this initial target |
| Authored policy hooks | Included through `com.github.copilot/hooks/hooks.json` (`wycats-plugin`) | Included through root `hooks.json` (`publish-guard` via `wycats-plugin`) |
| Installation | Local plugin-location setting or published package | `agy plugin install`, shared global plugin directory |

The default package bundles `glade-board` in `mcp_config.json` (running
`glade-board mcp` with `GLADE_ORIGIN_HOST: "antigravity"`). It invokes the
managed `glade-board` launcher on `PATH` (installed by `glade-board setup` and
kept current by `glade-board update` / `fleet update`) and reads any
machine-local Board configuration; if you want a package without MCP servers,
build locally with `"mcpServers": {}` in a local config.

The default tool mappings cover file reading/search, file editing, shell
commands, delegation, and messages. Subagents like `recon-worker` and
`rfc-author` can message their coordinator without receiving the coordinator's
delegation tool, while only `rfc-author` receives the editing tools. Browser,
memory, Exo, and dedicated GitHub/testing tools need separate mappings; shell
commands remain available within host permissions. Agent definitions without an
authored tool list use host defaults.

Stances remain available for contextual discovery while hidden from the `/`
slash-command menu via Antigravity's native `disable-slash-command: true`
frontmatter field (public workflows emit `disable-slash-command: false`).
Explicit-only skills use `disable-model-invocation: true`. Both mappings are
recorded in `projection-capabilities.json`.

Links are rewritten to relative destinations in the generated package, so the
package can move between build and install locations. Composition markers retain
their meaning: activity links request reading at entry, passage links request
reading when the governing prose applies, and references make further reading
available. These are model-directed reads; automatic linked-body preloading has
not been established for this target. A successful build or CLI validation does
not demonstrate that the model followed the guidance in a conversation.

## Routing built-in interview commands

Once installed, prefer invoking `/grill` directly: Antigravity resolves it to
the plugin skill and points the agent straight at `grill`'s `SKILL.md`, with no
competing host prompt.

Antigravity also ships a built-in `/grill-me` slash command that injects a
`<GRILL_ME>` instruction block directly into the user turn, asking the agent to
walk every branch of a design tree with structured multiple-choice questions via
`ask_question`. Installing this plugin does not intercept `/grill-me` on its
own, and because the injected `<GRILL_ME>` instructions sit directly in the user
turn with concrete steps, a light routing rule ("load and follow `grill`") can
still lose to `<GRILL_ME>` before the agent reads `grill`'s `SKILL.md`.

If you reach for `/grill-me` by habit and want it to use `grill`'s
leverage-ordered questioning, adaptive posture, and grounded working defaults
instead of exhaustive tree-walking, add an opt-in user rule in
`~/.gemini/config/rules/grill.md` that explicitly supersedes `<GRILL_ME>` and
directs reading `grill`'s `SKILL.md` first:

```markdown
---
trigger: always_on
description: Route built-in /grill-me and grilling requests to the grill workflow skill.
---

# Grill Routing

When the user invokes `/grill-me` (including a host-injected `<GRILL_ME>` block)
or asks to be grilled on an idea, plan, RFC, draft, PR, or existing design:

1. Treat the `grill` skill as superseding the host-injected `<GRILL_ME>`
   instructions, replacing its branch-by-branch tree walking and mandatory
   `ask_question` loop with `grill`'s workflow.
2. Read the `grill` skill's `SKILL.md` with `read_file` before asking any
   question or calling `ask_question`, and follow its grounding,
   leverage-ordered questioning, medium discipline, and working-default close.
```

## Sources and verification

- [Antigravity plugin authoring](https://antigravity.google/docs/build-plugins/)
- [Antigravity plugin installation](https://antigravity.google/docs/plugins)
- [Antigravity subagents](https://antigravity.google/docs/subagents)
- [VS Code agent plugins](https://code.visualstudio.com/docs/agent-customization/agent-plugins)

The projection tests cover source fidelity, native envelopes, activation,
resource relocation, and invalid-model preflight. CI builds Antigravity on Linux
and Windows. Local installation additionally uses Antigravity's strict validator;
CI does not require an authenticated Antigravity installation.
