# Trying the plugin

You change the quantity on one line of an invoice. The app calculates the
total three times. Could it calculate the total once and share the result
among all three callers?

The `wycats` plugin gives your coding agent skills drawn from this book.
One of them, [Recon](../skills/workflows/recon/SKILL.md), helps the agent
investigate a question like this one. You can start with a trace that shows
all three calls and ask the agent to find out what each caller does with
the result.

> “Use the wycats Recon workflow to investigate why this calculation runs several
> times for one edit. I want to understand which callers need it before deciding
> what to change. Start with [the relevant file or reproduction].”
> <cite>— [Setup guide · Try a first investigation](../docs/setup.md#try-a-first-investigation)</cite>

For your first investigation, think of a change you're considering in your
own project. What have you seen that makes you think it would help? Give
the agent a way to see it too.

The essay [Building together](../instructions/building-together.instructions.md)
asks the agent to reconsider a plan with you as you learn more. In
[Working through a change](../instructions/building-together.instructions.md#working-through-a-change),
an operation gets faster just as expected. Reviewing the callers reveals that
some calls may be unnecessary, while others serve a requirement nobody had
noticed.

## Set up the plugin

You can try Recon in any of the applications below. How the agent gets the
essay depends on which one you use.

**Codex.** After you [install the plugin](../docs/setup.md#install-in-codex),
Codex needs your permission to run the hook that loads the essay.

- In Desktop, open a local project folder before going to **Settings → Hooks**
  and selecting `wycats` (without an open project, Desktop can show “No hooks
  found” even with `wycats` installed). Look for **Load Building together
  guidance** under `SessionStart`.
- In the CLI, open Codex in your project and enter `/hooks` to find the
  `wycats` `SessionStart` hook.

Review the hook's source and command, trust it, and start a fresh chat so the
hook can run. An existing chat does not pick up the essay until you clear it or
Codex compacts it.

**Claude Code.** After installation, run
[`/wycats:setup-guidance`](../docs/setup.md#claude-code-persistent-guidance)
in your project. This saves a copy of the essay and adds an import to
`CLAUDE.md`. Run the command again whenever you update or move the plugin.
Each time, restart or resume Claude with project instructions enabled.
Before uninstalling, run `/wycats:setup-guidance remove` to remove the import
and the copy.

**VS Code with GitHub Copilot.** [Build and register the plugin](../docs/setup.md#vs-code-local-registration)
for Stable or Insiders, then reload that window. In a new local chat, the
plugin's hook supplies the essay with your first prompt. We haven't verified
whether the essay returns after compaction.

**Antigravity.** From a checkout of the repository with dependencies installed,
run [`pnpm install:antigravity`](../docs/antigravity.md#install-and-update).
Repeat after pulling updates. Start a new conversation and look for `wycats`
under **Customizations → Installed**. The plugin includes the essay as a
native `always_on` rule, so there's no hook to trust. We've verified that the
package passes validation and the CLI finds the plugin. We haven't yet
verified that the model receives the essay.

**Pi.** The [Pi Recon profile](../docs/setup.md#pi-recon-profile) includes
Recon and a selection of supporting stances. It leaves out the essay.

## What to look for

The [delivery checks](../docs/persistent-guidance.md#delivery-by-target)
tell you where we've seen the essay reach the agent. Even in those sessions,
that leaves open whether it helped. One way to judge the investigation is
to look at what the agent recommends once it understands the callers.

Suppose the agent suggests sharing one total. Then you remember that the
app shows how much the edit changed the invoice. Ask the agent to trace
the two totals it compares. If one caller reads the saved invoice and
another reads your draft, sharing a single result would make the difference
come out to zero.

What does the agent suggest now? If the third call supplies the invoice
preview, you can check together whether the preview and the comparison
always read the same version of the draft. Those two callers might be able
to share the draft total while the comparison keeps the saved total it needs.

In your own investigation, look for the same shift: does the recommendation
change when you learn what a caller actually needs, and can the agent point to
what is still unchecked?
