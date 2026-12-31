---
description: Always-on operational guardrails for checking local CLI capabilities, confirming authorization before publishing releases, and protecting default branches with repository rulesets.
metadata:
  wycats.context: persistent
---

# Operational guardrails

## Verify installed CLI capabilities first

Before claiming an installed CLI (`gh`, `git`, `pnpm`, `vercel`, or an agent
CLI) lacks a flag or subcommand, or guessing an invocation in code, scripts,
or probes, inspect the locally installed tool with `<tool> --version`,
`<tool> --help`, and `<tool> <subcommand> --help`. Installed CLIs add
subcommands and flags after training cutoffs, and guessing a flag in a probe
can trigger unintended side effects or inference.

## Confirm authorization before publishing releases

Get explicit user authorization before taking any action that publishes a
package or binary release, including merges or tags that trigger automated
publication workflows. Authorization covers that one release; follow-up fixes
require a fresh decision. When preparing, verifying, or publishing a release,
follow [Release Verification](../skills/workflows/release-verification/SKILL.md "composition:reference").

## Protect default branches with repository rulesets

Every GitHub repository default branch should be protected by the canonical
repository ruleset (PRs required, signed commits, review thread resolution, no
deletions or force-pushes, no admin bypass) rather than ad-hoc legacy rules.
When creating a repository, configuring CI protection, auditing unprotected
branches, or checking public-OSS readiness, follow
[GH Branch Protection](../skills/workflows/gh-branch-protection/SKILL.md "composition:reference").
