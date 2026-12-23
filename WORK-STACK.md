# Work stack

Updated 22 December 2026. The website, plugin release, and `wycats-plugin`
cross-host native runtime rollout are complete. Our next concrete trial of the
editorial-judgment cue remains revising [site/TRYING.md](site/TRYING.md) so the
first-use guide reflects Antigravity and Codex Desktop's project-first hook
setup. The larger behavior experiments and the local collaboration-tools MCP
wrapper remain parked.

## Next use of editorial judgment

“Use your editorial judgment here” is our working cue for considering what a
reader needs and how writing, typography, visual composition, navigation, and
interaction could help. The agent has room to notice a problem the user has
not named or propose an approach they have not considered. We develop the
proposal together. The user's response helps refine it and clarify what matters.

For example, the user says the contents are hard to follow. The agent considers
what someone arriving at the book might be trying to learn and proposes
organizing the entrances around questions they recognize, such as “The design
feels wrong, but it’s hard to say why.” Together, they try the proposed questions.
The user's reactions help them clarify what was hard to follow and refine where
each question leads.

Try the cue on work that already needs doing. Bring forward worthwhile ideas
the user hasn't supplied, and explain the reading problem your proposal
addresses. When the user asks for a change, work out why it matters to them.
Use what you learn to improve the proposal and make better judgments about
parts of the work you haven't discussed yet.

If we keep a record between tasks, it should explain why the user's feedback
mattered and what it helped us understand. Include an example and a link to the
conversation alongside the shared phrase. In a new task, the agent can return
to that exchange and use what we learned to make judgments about situations
we haven't discussed.

We can decide through use what belongs with the project, what should be
available across projects, and whether tools would help us find and revise
these records. The same explanation could also help brief another agent.

## Released

- **Collaboration guidance.** PRs [#71](https://github.com/wycats/ai-plugin/pull/71)
  and [#72](https://github.com/wycats/ai-plugin/pull/72) clarified the agent's
  contribution, developed the example of reconsidering a planned optimization,
  and improved discovery of Architectural Distillation.
- **The reading edition.** PRs [#66](https://github.com/wycats/ai-plugin/pull/66)
  through [#73](https://github.com/wycats/ai-plugin/pull/73) completed the question
  guides, reading-and-return navigation, Fellowhand update, illustration
  placement, and website polish. The site is at <https://ai.wycats.dev/>.
  [The setup page](https://ai.wycats.dev/trying.html) connects reading with use.
  [site/STYLE.md](site/STYLE.md) records the editorial conventions.
- **Collaborative Rereading.** PR [#67](https://github.com/wycats/ai-plugin/pull/67)
  integrated the workflow and subsumed Dangling Thread Review. Recover unfinished
  work through `collaborative-rereading`.
- **Antigravity.** PR [#74](https://github.com/wycats/ai-plugin/pull/74) added a
  build and installation target. Installation was verified in Antigravity and
  VS Code. Antigravity's model-context delivery remains to be observed, as
  described in [persistent guidance](docs/persistent-guidance.md).
- **Codex setup.** PR [#75](https://github.com/wycats/ai-plugin/pull/75) named the
  hook “Load Building together guidance” and documented opening a local project
  before reviewing Desktop hooks. The November 29 check found the published hook
  enabled and trusted in Personal, Gateway, and Original. Changing its label
  requires renewed trust after upgrading from the earlier hook.
- **Work stack and editorial-judgment direction.** PR
  [#76](https://github.com/wycats/ai-plugin/pull/76) reconciled the post-release
  work stack and recorded the editorial-judgment trial.
- **Pull request descriptions and media attachment.** PR
  [#77](https://github.com/wycats/ai-plugin/pull/77) improved GitHub PR
  readability and visual-evidence guidance in `gh-write-pr-description`. PR
  [#78](https://github.com/wycats/ai-plugin/pull/78) adds the canonical
  `gh-attach-media` workflow and links it from `gh-write-pr-description` so
  Codex and Antigravity share the same `gh ... --attach` procedure.
- **Delegation workflow and Desktop update guidance.** Harvests the
  host-agnostic `delegation` workflow, companion `thread-coordinator` updates,
  and Desktop plugin update documentation in [README.md](README.md) and
  [docs/setup.md](docs/setup.md) from the December 3 collaboration-tools trial
  while leaving the local MCP runtime wrapper parked.
- **`wycats-plugin` cross-host runtime and signed releases.** PRs
  [#109](https://github.com/wycats/ai-plugin/pull/109) through
  [#112](https://github.com/wycats/ai-plugin/pull/112) introduced the native
  Rust `wycats-plugin` runtime (publish-guard hook, session-start guidance,
  `doctor`, `claude-guidance`, and `self-update`), cut over all host manifests
  from bundled Node/JS hook scripts, shipped Authenticode-signed `v0.1.1`
  Windows MSI releases via Azure Artifact Signing, submitted the initial WinGet
  package ([microsoft/winget-pkgs#514757](https://github.com/microsoft/winget-pkgs/pull/514757),
  passing all 10 checks and awaiting moderator merge), and wired automated
  future WinGet updates through the dedicated `wycatsbot` fork.
- **Grill workflow (`grill`).** PRs
  [#98](https://github.com/wycats/ai-plugin/pull/98) and
  [#105](https://github.com/wycats/ai-plugin/pull/105) added the cross-harness
  interview workflow, followed by empirical tuning of grounded working defaults,
  selective inspection, and conviction-preserving closes.

All publication workflows and the website deployment succeeded through
[#112](https://github.com/wycats/ai-plugin/pull/112). Merging to `main`
publishes the plugin and deploys the site. The user approves the merge after
checks and review. Antigravity remains updated explicitly via
`pnpm install:antigravity`.

## Parked experiments

**Recognizing when to reconsider a decision.** The Demand Files episode led us
to ask why an agent with relevant guidance kept making incremental improvements
until the user prompted a larger reconsideration. Later experiments examined
evidence provenance and checking the reasons for the current direction.

In the publication trial, the agent chose prepared hosting while adapter v1
rejected demand rendering. With v2, it recommended demand rendering. With an
offline requirement, it proposed a separate archive output. The user judged
both recommendations sensible and chose to land the guidance. The trial leaves
its causal effect open because it had no matched comparison with the earlier
guidance. The user deferred further experiments for a dedicated effort.

**Writing and predicting reading preferences.** The model comparisons and Jev
work informed revisions to Reader Orientation, Editorial Reader, and the style
guide. The user's feedback emphasized concrete openings, clear relationships,
details connected to the larger idea, and conclusions supported by those
details. Whether model choice, preparation, or evaluator guidance reliably
improves writing or predicts the user's preferences remains open. The original
passages, judgments, and predictions remain in the local experiment records.

**Collaboration tools MCP wrapper.** On December 3, 2026, a local Codex preview
(`0.1.0-collaboration.20261203.3`) exercised Fable and Neon design/review work
through a local MCP adapter over `agent-delegation`. Both initial assignments
and follow-up reviews completed and were accepted, while `wait_assignments` hit
Desktop's 300-second MCP transport timeout six times. The host-agnostic
`delegation` workflow and Desktop update documentation were harvested into
`main`; the MCP server package, local packager, and first-use tool reference
remain parked on local branch `wycats/collaboration-tools-20261203` until
quiet-wait transport is resolved.

## Other open questions

- **First-use guide (`site/TRYING.md`).** Next planned editorial-judgment pass:
  update the first-use route to cover Antigravity and Codex Desktop's
  project-first hook step, opening with a concrete investigation before setup
  mechanics.
- **Multi-seat design review.** A local Antigravity workflow skill
  (`multi-seat-design-review`) remains machine-local until it receives a
  [QUALITY.md](QUALITY.md) pass to compose cleanly with the plugin's stances.

- **Supporting-context delivery.** The Copilot SDK bridge was demonstrated
  programmatically from a checkout. Its integration with installed sessions
  remains to be qualified. See the
  [runtime projection contract](docs/runtime-projection-contract.md).
- **Learning from consequential work.** The Glade ordinary-workflow example
  remains a possible case if it can answer a further question about language,
  delivery, or discovery.
- **Curated subsets.** [Leah's proposal](docs/curated-upstream-subset-consumption.md)
  awaits direction.
- **Writing and Revision.** The workflow remains a provisional draft.
- **Native Editorial Reader delivery.** Invocation in an installed host remains
  to be qualified. See the [evaluation notes](evals/README.md).
- **Situational discovery.** The
  [prototype](experiments/situational-discovery/README.md) remains experimental.
- **Later reading-edition work.** Quieter capitals and numerals, mid-paragraph
  annotations, multiple notes per page, additional initials, and a larger
  relationship map can return when a reading needs them. Fellowhand is developed
  separately.

## Local working material

Ignored `.runtime/` directories hold supporting evidence outside a clean clone.
The following root locations were present on December 10:

| Material | Location |
| --- | --- |
| Original expertise exchanges and interpretation | `/Users/wycats/Code/vscode-ai-plugin/.runtime/expertise-rereading-2026-11-07/` |
| Continuing-agent experiments | `/Users/wycats/Code/vscode-ai-plugin/.runtime/implications-*/` |
| Collaboration tools pilot observations, wait-recovery records, and spend verification | `/Users/wycats/Code/vscode-ai-plugin/.runtime/collaboration-tools-20261203/` |

Earlier records placed material in separate worktrees under
`/Users/wycats/Code/vscode-ai-plugin.worktrees/` (`shared-expertise`,
`reading-release`, `name-codex-startup-hook`, `stance-discovery`, and
`website-persona-polish`). Those worktrees were absent from the local inventory
on December 10. Recover the original evidence before relying on details beyond
the summaries retained here. Local branch `wycats/collaboration-tools-20261203`
preserves the uncommitted December 3 MCP wrapper prototype, and local branch
`wycats/pr58-finish` preserves the October 17 custodial checkpoints.

The earlier visual identity guide and illustration studies were kept where
that work began. This file's history before November 5 lists their paths.
[Illustration studies](.agents/skills/illustration-studies/SKILL.md) records the
working method.
