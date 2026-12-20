---
name: rfc-writing
description: Use when drafting or revising an individual RFC or design
  proposal, reconciling its prose with implementation and experience, or
  working inside an external project's RFC process. Carry the design's
  reasoning and commitments through the work.
metadata:
  wycats.kind: workflow
  wycats.user-invocable: "true"
  wycats.invocation: contextual
---

# RFC Writing

An RFC is a public technical essay and specification that carries a design's
reasoning and commitments across the work that shapes it. Readers who were not
in the originating conversation need to see the concrete snag that motivates the
change, build the right mental model through realistic examples, inspect the
exact contract an implementer can rely on, and judge the tradeoffs honestly.

[Write for people who will encounter the design without this conversation](../../stances/public-design-reasoning/SKILL.md "composition:load context=activity").
As discoveries change your understanding,
[reconsider what earlier evidence and decisions now mean](../../stances/interpretive-synthesis/SKILL.md "composition:load").

Read the project's RFC README, template, and relevant source files first to
ground domain vocabulary, exact identifiers, and local conventions. Then,
immediately before writing your first line of prose, read
[the bundled RFC exemplars](exemplar.md) so its voice and pacing are the
freshest text in context. Keeping the exemplar last ensures older rough drafts
or bullet-heavy Stage 0 notes in a repository inform facts without pulling new
prose back into outline cadence.

## Match the document's genre to its stage

Stage 0 and Stage 1 are **different kinds of documents**, not a thin version and
a padded version of the same form:

**Stage 0 (`docs/rfcs/ideas/<slug>.md`) is a tight problem-and-model note.**
Its job is to make Vision Steering (`0→1`) possible quickly: name the lived
snag, articulate the core conceptual distinction that unlocks a solution,
sketch the rough direction, and capture the open questions a Stage 1 proposal
would need to settle. Draft Stage 0 notes directly in the main chat and leave
speculative schema tables, drawbacks, and full specification sections unwritten
until the problem is chosen.

**Stage 1+ (`docs/rfcs/XXXX-slug.md`) is a full Rust/Ember-style design essay
and formal specification.** Crossing `0→1` explicitly requires re-authoring the
Stage 0 note into this form so no bare idea sketch ever sits numbered at
`stage: proposal`.

If the project uses this plugin's staged RFC process, use
[RFC Flow](../rfc-flow/SKILL.md "composition:reference") for portfolio triage,
WIP caps, and human-confirmed stage gates. If the project has no staged process,
describe the decision and its basis in ordinary language and agree with the user
before introducing formal stages.

## Choose the right drafting context

Long coding chats accumulate dozens of turns of diffs, terminal output, and
compressed bullet summaries. Writing a full Stage 1 RFC at the tail of that
history pulls the prose toward chat-assistant outlines even when you know better.

Draft **Stage 0 problem-and-model notes** directly in the main chat.

For **Stage 1+ authoring and `0→1` expansion**, separate design alignment from
prose composition:

1. **Check whether the core design is settled enough to author.** When the
   lived snag, conceptual split, running scenario, and load-bearing choices are
   already settled from the conversation, prepare a compact design brief and
   delegate authoring directly to
   [RFC Author](../../../agents/rfc-author.agent.md "composition:reference")
   in a clean context.
2. **Pause when major uncertainty would reshape the design.** When one to three
   load-bearing choices are still open—or uncertainty is high enough that a full
   draft would guess at the shape—either settle those choices with the user
   first ([collaborative grounding](../../stances/collaborative-grounding/SKILL.md "composition:load"))
   or share the one-page design brief (snag, core nouns, running scenario,
   steelmanned alternative, open calls) for a quick nod before invoking
   [RFC Author](../../../agents/rfc-author.agent.md "composition:reference").
3. **In runtimes without subagents** (or for targeted revisions to an existing
   RFC), read [the bundled exemplars](exemplar.md) immediately before editing
   and apply the same affirmative narrative spine directly.

A good design brief for [RFC Author](../../../agents/rfc-author.agent.md "composition:reference")
carries the lived snag, the organizing conceptual split, one concrete running
scenario, settled decisions, unsettled tensions to keep sharp in `Unresolved
Questions`, the target file path and stage, and the exact source files to
ground against.

## Inhabit the Rust / Ember RFC gravity well

Write as an experienced systems or framework designer addressing smart peers who
were not in the room: people who know the codebase's idioms, will immediately
ask why a simpler approach does not suffice, and need a trustworthy mental model
before they buy into the machinery. Preserve
[the user's voice, priorities, and emphasis](../../stances/authorial-continuity/SKILL.md "composition:reference")
so the argument reflects what actually matters to them.

Four affirmative moves give the RFC its spine so connected prose becomes the
path of least resistance from opening line to closing section.

### Open with the concrete surface (`Summary`)

State the change and what it makes possible in one or two crisp paragraphs.
Whenever the RFC introduces a visible surface (API, syntax, CLI, config, or
interaction), show a short Before → After snippet or minimal concrete example
right inside `Summary` shaped to render cleanly on screen (as in Ember RFC 0410
or Rust RFC 2005). Keep `Summary` pure prose when the change is purely internal
or architectural.

### Build intuition through a lived snag and a running scenario (`Motivation` and `Guide-Level Explanation`)

Nudge toward Niko Matsakis's warmer, collegial walkthrough voice (Rust RFC 2094,
Ember RFC 0410). Start `Motivation` from a real situation in the codebase where
the natural thing breaks, showing *how* the current mechanism causes the
failure. In `Guide-Level Explanation`, teach the organizing mental model (the
boundary or distinction that untangles what was previously conflated), then
carry **one realistic running example** through ordinary use, a tricky collision
or edge case, and a failure mode so readers can predict behavior without reading
the source.

### Shift cleanly into economical specification prose (`Reference-Level Explanation`)

Move into crisp, concept-driven engineering prose (closer to withoutboats's Rust
RFC 2394 or Ember RFC 0213) organized by semantic subsystem or invariant. Give
each distinct contract, handler stage, or subcommand its own `###` or `####`
subheading followed by short 2–4 sentence paragraphs (and compact tables where
structured lookup genuinely helps) rather than compressing specification rules
into bold-lead-in bullet lists. When exhaustive matrices, edge-case proofs, or
non-goals would bog down a first read, layer the explanation (Rust RFC 2094) or
move them into labeled Appendices (Rust RFC 3498).

### Steelman the real rival and close cleanly (`Drawbacks`, `Rationale and Alternatives`, `Prior Art`, `Unresolved Questions`)

Name the smartest alternative a skeptical maintainer would propose, give it its
genuine upside, and show which concrete force in this system tips the decision.
Write `Drawbacks`, `Rationale and Alternatives`, and `Prior Art` in short honest
paragraphs, and give each substantive topic in `Unresolved Questions` its own
`###` subheading and prose framing (as in Rust RFC 2394 and Ember RFC 0410) so
the second half of the RFC never collapses into a bold-lead-in checklist.

Handle terminology with restraint: define new terms inline where the reader
first needs them (Ember RFC 0213, Rust RFC 2394), and add a brief `##
Terminology` section right after `Summary` only when existing words in the
codebase are genuinely overloaded and would otherwise cause misreading (Ember
RFC 0410).

Maintain clean visual rhythm and plain punctuation across the whole document:
short single-purpose paragraphs (2 to 4 sentences), conceptual `###` / `####`
subheadings, concrete code or trace blocks, ordinary punctuation (periods,
commas, colons, parentheses rather than em-dash chains), and plain unbolded
lists reserved strictly for genuinely flat enumerations (identifiers, flags, or
brief candidate options).

When familiarity with the work may hide a missing connection or second-half
compression, invite
[Editorial Reader](../../../agents/editorial-reader.agent.md "composition:reference")
for a fresh pass from the intended reader's starting point.

## Match ongoing work to what remains uncertain

A stage tells participants what has been agreed and what still needs to be
learned. The activity alone does not establish the stage: a prototype can help
choose a direction long before anyone commits to supporting it.

Across different RFC processes (Ember, Rust, TC39, or custom project tracks),
these recurring decision questions help you interpret whatever stages the
project defines and choose useful work:

**Is the problem worth pursuing?** Show who encounters it, what they are trying
to do, and where current approaches fall short. A Stage 0 note or small spike
may reveal that the problem needs to be framed differently before anyone invests
in a full Stage 1 proposal.

**Can we commit to this direction?** Explain the proposed behavior and the
tradeoffs behind it. Make remaining questions explicit enough that people can
judge whether to begin implementation, distinguishing details implementation
can settle from uncertainties that could overturn the direction.

**Can we support what was built?** Compare the implementation with the design,
including compatibility and the material people need to use it. Establish which
interfaces and behaviors the project is prepared to support.

**Has it reached users?** Verify where the change is available and to whom,
recording the relevant release, deployment, or publication so later reports of
use refer to a concrete version.

**Should people adopt it?** Examine experience with the feature and the support
around it. When several RFCs contribute to one practice, evaluate whether people
can use and learn that practice as a whole.

As the design develops, identify questions that another prose revision cannot
settle. Use [PER](../per-cycle/SKILL.md "composition:reference") to organize
implementation or an experiment around those questions. PER develops and tests
understanding through a particular episode of work; the RFC preserves what that
episode changes about the design and its commitments.

## Return discoveries to the design

When implementation or use changes your understanding, identify which
assumptions deserve another look. Share the evidence with people who can help
interpret it, including those whose work relies on the decision. The exchange
may change what the observation means before it changes the design.

For example, a proposal gives an investigator tools to delegate work. A trial
reveals that its workers also need to initiate conversations, although they
should remain unable to create agents. The design now needs to distinguish
communication from delegation. That finding changes both the capability model
and what must be checked in older configurations.

Trace the consequences through the proposal. Revise the behavior, examples, and
rationale that depended on the earlier assumption, and preserve a brief account
of why an agreed decision changed following the project's amendment practice.
For a change to commitments others rely on, bring the affected decision back to
the people authorized to make it while keeping the existing commitment visible.

```text
when a finding calls the design into question:
  examine it with the relevant evidence and participants
  identify which assumptions and commitments it affects
  develop the revision and seek any required decision
  check the affected work and update the design account
```

## Bring the next decision with its evidence

[Assess what the work establishes against its expectations](../../stances/hypothesis-evaluating/SKILL.md "composition:load").
A successful build supports different claims from observed use. Explain which
requirements for the next stage are satisfied and which remain open, with
evidence appropriate to those claims. Request a stage transition when the user
has explicitly asked for it or has confirmed it after seeing the readiness
evidence, and follow the project's review and approval process for the
transition itself.

As implementation becomes available, connect the RFC to the documentation that
teaches its use. Keep the rationale and consequential revisions available to
future readers while directing everyday usage questions to the maintained
documentation.
