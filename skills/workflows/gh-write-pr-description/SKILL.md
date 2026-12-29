---
name: gh-write-pr-description
description: Use when drafting, updating, or reviewing a GitHub pull request
  title or body. Build the reviewer's intuition for the change, preserve the
  author's judgment and relationship with the readers, follow the repository
  template, and keep evidence at the strength it supports.
metadata:
  wycats.kind: workflow
  wycats.user-invocable: "true"
  wycats.invocation: contextual
---

# GH Write PR Description

Carry the reasoning behind a change into review. Build the reviewer's intuition
for why the change exists, then explain how it works, what changes for users or
maintainers, and where its limits are.

[Keep the author present through the judgment the description carries](../../stances/authorial-continuity/SKILL.md "composition:load")
and the way it addresses its readers.

This skill has three phases: recover the change's reasoning and the author's
position, draft and revise a coherent PR description with the author, then
evaluate the finished artifact from the reader's side.

## Core tension

The reviewer needs enough context to build the right intuition, while every
additional sentence competes for their attention.

Working context accumulates commands, file inventories, false starts, private
shorthand, design discoveries, and evidence. Carry forward the history that
makes the decision intelligible and the evidence that shapes reviewer
confidence. Keep the rest in its useful working context.

Framing belongs to the whole description. An accurate detail can still weaken
it by competing with the central idea. Let complexity determine the length.
Each part earns its place by helping the reviewer understand or evaluate the
change.

## Phase 1: Recover the reasoning

Read the repository's PR template first and honor sections that carry real
reviewer value, while omitting boilerplate `Verification` or `Validation`
checklists that only repeat automated CI. When there is only one top-level
section or no template, open directly with the motivation and use concise
semantic subheadings (`### ...`) rather than mechanical template scaffolding.

Inspect the issue or request, the diff and relevant code, the surrounding
design, the evidence, and the parts of task history that explain the change.
[Recover the reasoning by reading the details and the whole in light of one another](../../stances/interpretive-synthesis/SKILL.md "composition:load"). When the material supports it, make this path visible:

```text
situation or force -> observation -> author's judgment -> change -> consequence
```

Preserve the design and learning history that makes the decision
understandable. Replace private conversation shorthand (e.g., `Path 1`,
`Track A`, `Phase 2`) with plain domain language unless the label is an
established repository or RFC term.

[Develop what the author wants to say to these readers with them](../../stances/collaborative-grounding/SKILL.md "composition:load"),
using the current conversation and sources close to the PR. Keep user,
agent, and third-party language distinguishable while forming the description.

## Phase 2: Draft with the author for the reviewer

Write the title so the intended reviewer can understand the concrete change
before reading the body. Prefer ordinary behavior words. Use project terms that
already carry shared meaning for this audience. Let the title establish the
same change the body and evidence will explain.

Use `Why` to build the reader's intuition. Begin with the situation that made
the change necessary. Show what the author learned and why this change is the
right response. Explain enough that the implementation feels like a consequence
of the reasoning. When the change needs a durable design explanation,
[write for the people who will use, implement, and maintain it](../../stances/public-design-reasoning/SKILL.md "composition:load").

Use the remaining template sections to:

- Describe behavior and mechanism at the level needed to review the change.
- Put risks, tradeoffs, constraints, deferred work, and concrete review
  questions where they can guide attention.
- Describe user-facing changes in terms of the experience before and after the
  change. Include links to live preview deployments (and the specific routes to
  inspect) whenever a preview environment exists.
- Omit `Verification` / `Validation` checklists when automated CI covers the
  checks. State non-CI evidence or limitations only when they change what a
  reviewer can conclude, and keep command logs in CI output or task closeout.

### Screenshots and visual evidence

Whenever a PR changes rendered UI, visual layout, documentation styling, or
interactive behavior, include visual evidence proactively—both to speed up
review and for posterity in PR history:

- **Place visuals right after `Why`:** Put screenshots or short videos right
  after the motivation, before implementation details, so reviewers see the
  change immediately.
- **Show the meaningful differences:** Capture before and after when modifying
  existing UI, Light and Dark modes when theming is affected, and the key
  responsive widths or interactive states that demonstrate the change. Use the
  same terms for the improvement across the title, body, and captions.
- **Stack wide screenshots full-width:** Place wide captures under short
  subheadings (such as `### Light` / `### Dark` or `### Before` / `### After`)
  rather than squeezing them into narrow side-by-side Markdown tables.
- **Attach permanently with `gh ... --attach`:** Upload local images and videos
  using the [GitHub media attachment workflow](../gh-attach-media/SKILL.md "composition:reference")
  (`gh pr create --attach` or `gh pr edit --attach`, GitHub CLI `>= 2.99.0`)
  so GitHub hosts them permanently under `user-attachments`. Avoid temporary
  gists, committed review-only binaries, or private-repo `raw.githubusercontent.com`
  URLs that fail to render, and verify the resulting PR body contains permanent
  attachment URLs.

### Visual readability on GitHub

Write for how GitHub renders Markdown, not as a raw diff summary:

- **Avoid inline code-pill overload:** Reserve backticks for exact commands,
  flags, or code identifiers where code styling aids comprehension. Write
  product names, concepts, and general references as plain prose.
- **Skip file inventories:** Do not append parenthetical file lists to headings
  or bullets (`(a.ts, b.ts)`); the Files tab already lists every touched file.
- **Prefer short prose under `###` headings:** Use 1–3 sentence paragraphs under
  descriptive `###` subheadings instead of deeply nested multi-sentence bullets.
- **Prevent inline PR-title expansion:** GitHub expands bare `#123` references
  into full PR titles inline. Use explicit Markdown links (`[#123](url)`) when
  referencing another PR inside a sentence.

[Keep the wording attached to the concrete work and circumstances](../../stances/relational-continuity/SKILL.md "composition:load").
Let the material determine the structure. Put a draft in front of the author
early, then work on the actual words together:

```text
repeat:
  1. Put the current title and body in front of the author.
  2. Revise what the description says and the actual words together so it
     carries the author's judgment in language they would use with these
     readers in this concrete situation.
until the author is ready to read the description from the reader's side
```

## Phase 3: Read it from the other side

Read the completed description as a reviewer who did not participate in the
work. It should give them an intuition they can use: why the change exists, why
it takes this form, and what matters when they encounter an unfamiliar detail.

Look for breaks in the account. The title, body, evidence, and visual artifacts
should describe the same change. The reviewer should be able to distinguish
what was observed from what the author concluded, understand how strongly the
evidence supports that conclusion, and see where confidence ends. When evidence
comes from different surfaces,
[establish that it bears on the same behavior](../../stances/observational-grounding/SKILL.md "composition:load")
before combining it into one claim.

[Return to the working material for omissions that would change the review](../../stances/gap-reading/SKILL.md "composition:load"):
a live tradeoff, limitation, deferred
piece of work, or decision the reviewer needs to make.

Read it again as a communication from this author to these readers. The
language should carry the author's judgment and fit the relationships and
current context around the review.

Invite a fresh editorial reading when familiarity with the change may hide a
missing explanation or an unintended implication. Give the
[Editorial Reader](../../../agents/editorial-reader.agent.md "composition:reference")
the draft, its audience, and the underlying work. Let its reading develop before
explaining your editorial choices. Discuss consequential differences and return
to the revised description to see what it now communicates. Bring resulting
revisions back through the author before publication.

### Re-read before merging

Review commits routinely shift scope, fix edge cases, or invalidate earlier
screenshots. Before requesting or performing a merge, reread the current title,
body, visual evidence, and final diff together as one artifact rather than
assuming the opening description still accounts for the final head.

Check specifically for drift introduced since the description was last updated:
stale screenshots, videos, or preview links; claims or evidence tied to an
earlier commit; names or examples that no longer match the final code; and
risks or deferred choices that changed during review. When the change affects
sibling repositories sharing a contract or vision,
[keep sibling dispositions explicit](../thread-coordinator/SKILL.md "composition:reference")—linking
each affected sibling as **synced / landed**, **in progress / in review** (with
any merge-order or release prerequisite noted), **deferred with owner and
trigger**, **unaffected for a stated reason**, or **unknown** (kept visible as
an open risk rather than omitted). If the re-read uncovers a substantive shift
in framing or behavior, bring the revised description back through the author
before publishing it.
