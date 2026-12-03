# Work stack

Updated 2 December 2026. The website and plugin release is complete. Our next
question is how a short, shared phrase can invite the agent to draw on its
existing expertise and contribute ideas the user might not think to ask for.
The larger behavior experiments remain parked.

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

Try the cue on work that already needs doing. Bring a concrete proposal and
explain the reading problem it addresses. Use the user's reactions to improve
the proposal and clarify what “editorial judgment” means between us.

Look for whether the agent brings forward worthwhile ideas the user hasn't
supplied. When the user asks for a change, work out why it matters to them.
Use what you learn to make better judgments about parts of the work you
haven't discussed yet.

The work-stack reconciliation is one such task. Someone returning to the project
needs to find the current question and next move before investigating completed
releases. The longer proposal and its source exchanges remain in local working
material below.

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

All publication workflows and the website deployment succeeded for #75.
Merging to `main` publishes the plugin and deploys the site. The user approves
the merge after checks and review.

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

## Other open questions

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
The following locations were present on December 1. Worktree names below are
under `/Users/wycats/Code/vscode-ai-plugin.worktrees/`.

| Material | Location |
| --- | --- |
| Shared-expertise proposal | `shared-expertise/.runtime/shared-expertise/PROPOSAL.md` |
| Original expertise exchanges and interpretation | `/Users/wycats/Code/vscode-ai-plugin/.runtime/expertise-rereading-2026-11-07/` |
| Continuing-agent experiments | `/Users/wycats/Code/vscode-ai-plugin/.runtime/implications-*/` |
| Writing comparisons and Jev work | `reading-release/.runtime/editorial-fanout-2026-11-05/` and `reading-release/.runtime/editorial-breadth-2026-11-05/` |
| Editorial synthesis | `reading-release/.runtime/editorial-synthesis-2026-11-06/` |
| Reading navigation and release reviews | `reading-release/.runtime/reading-polish-review-2026-11-03/`, `reading-release/.runtime/reading-finish-2026-11-06/`, and `reading-release/.runtime/release-review/` |
| Hook publication and profile checks | `name-codex-startup-hook/.runtime/hook-label-publication-2026-11-27/` |

Earlier records placed the publication and compatibility trials in the
`stance-discovery` worktree and the website persona review in
`website-persona-polish`. Those worktrees were absent from the local inventory
on December 1. Recover the original evidence before relying on details beyond
the summaries retained here.

The earlier visual identity guide and illustration studies were kept where
that work began. This file's history before November 5 lists their paths.
[Illustration studies](.agents/skills/illustration-studies/SKILL.md) records the
working method.
