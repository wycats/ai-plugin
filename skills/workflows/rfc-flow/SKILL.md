---
name: rfc-flow
description: Use when driving a project's planning, triage, implementation, and
  stabilization through staged RFCs, managing WIP across stages and epics,
  advancing an RFC across a stage gate, or bootstrapping a repository for
  staged RFC flow.
metadata:
  wycats.kind: workflow
  wycats.user-invocable: "true"
  wycats.invocation: contextual
---

# RFC Flow

Let RFC transitions drive the flow of work. Each stage names a commitment and
the uncertainty the next round of work is meant to resolve. Investigations,
spikes, PER cycles, and epics exist to move a small batch of RFCs across
concrete stage gates, returning what the work teaches to the design before
anyone commits to the next stage.

[Develop the direction in view of what the work should make possible](../../stances/vision-steering/SKILL.md "composition:load context=activity").
As investigations, implementation, and real use revise your understanding,
[reconsider what earlier commitments and observations now mean](../../stances/interpretive-synthesis/SKILL.md "composition:load").

This workflow owns portfolio and lifecycle flow: triage, WIP gates, epic
selection, stage transitions, and canon consolidation. For crafting or revising
an individual proposal, or working inside an external project's RFC process,
use [RFC Writing](../rfc-writing/SKILL.md "composition:reference").

## What earns an RFC

An RFC records a durable decision about how the system works: its architecture,
public interfaces, contracts, invariants, or user-facing behavior. Bug fixes,
routine refactors, test hygiene, and one-off execution plans belong in tactical
records (`docs/per/`, issues, or pull requests), not in `docs/rfcs/`.

The judgment call is recognizing when a tactical change quietly alters a
durable contract. A refactor that changes a failure invariant or public boundary
earns an RFC; one that preserves the contract does not. Keeping tactical churn
out of `docs/rfcs/` is what keeps the corpus small enough to act as the
project's map.

## The five stages and their steering gates

Every transition is a steering event that requires explicit human confirmation.
A merged pull request, a passing test suite, or a finished PER cycle supplies
evidence for a gate, never an automatic transition.

Agents may capture a new Stage 0 idea freely, subject to the Stage 0 WIP check
below. Every promotion (`0→1`, `1→2`, `2→3`, `3→4`), demotion (`2→1`), and
withdrawal requires explicit user confirmation.

- **Stage 0: Idea (`docs/rfcs/ideas/<slug>.md`).** A tight problem-and-model
  note: the lived snag, the core conceptual split, rough direction, and open
  questions—worth capturing, not yet worth a full specification. **Vision
  steering (`0→1`)** confirms the problem matters now *and* requires expanding
  the Stage 0 note into a full Rust/Ember-style Stage 1 proposal via
  [RFC Writing](../rfc-writing/SKILL.md "composition:load") (and
  [RFC Author](../../../agents/rfc-author.agent.md "composition:reference")
  when delegating from a coding chat) before it lands at
  `docs/rfcs/XXXX-slug.md` with `stage: proposal`. No bare Stage 0 note should
  sit numbered at Stage 1. When the user explicitly asks to design a new durable
  feature directly, draft the Stage 1 proposal (checking uncertainty first per
  RFC Writing) and ask for `0→1` confirmation with the full proposal in view.
- **Stage 1: Proposal (`stage: proposal`).** The problem is accepted; find the
  right design. **Design steering (`1→2`)** commits to the design shape and
  authorizes implementation.
- **Stage 2: Accepted (`stage: accepted`).** The active contract being built.
  **Readiness steering (`2→3`)** confirms that implementation matches the
  revised design, verification passes, and present-tense canon updates are
  written.
- **Stage 3: Available (`stage: available`).** Built, documented, and usable;
  observe how it holds up in real use. **Stabilization steering (`3→4`)**
  confirms real-use fit against the canon and freezes the RFC as an immutable
  historical record. In a solo repository with no external release lag, `2→3→4`
  may be confirmed together once dogfooding is complete.
- **Stage 4: Recommended (`stage: recommended`).** Settled practice. Everyday
  truth lives in `docs/canon/`, and the RFC body stays frozen.

Any pre-Stage-4 RFC may move to `stage: withdrawn` with a brief withdrawal note
so dead ends are not rediscovered.

```text
before capturing an idea or pulling new work:
  inspect docs/rfcs/ideas/ and active stage counts (accepted, available)
  if ideas/ is at cap -> prompt a brief triage before adding another
  if available (stage 3) is non-empty or over cap -> propose finishing 3->4 first

drive current epic (1-3 target transitions in docs/rfcs/README.md):
  for each target transition:
    match tactical work (recon, PER) to the stage's open uncertainty
    if stage-2 implementation breaks an agreed commitment:
      keep the agreed commitment visible, pause affected work, and re-steer (amend or 2->1)
    present readiness evidence and confirm the stage gate with the user
    on 2->3: also surface sibling stage-3 RFCs ready for 3->4 freeze
```

## Trigger meta-triage from the repository itself

Without a lifecycle tool prompting triage, time-based advice ("run an occasional
triage") goes unexecuted. Attach three repo-observable pull checks to work you
are already doing:

1. **Before capturing a Stage 0 idea:** count files in `docs/rfcs/ideas/`. If
   the pool is at cap (default 8–10), pause before appending another file and
   prompt a brief triage so one or two ideas are promoted (`0→1`), placed in
   `Next Epic`, withdrawn, or demoted to tactical work.
2. **Before pulling new work (`0→1` or `1→2`):** inspect active `accepted` and
   `available` RFCs. Follow a right-to-left finishing bias: when `available`
   (Stage 3) holds stale items or exceeds cap (default 5), ask whether to close
   or withdraw at least one Stage 3 RFC before starting a new design or build.
3. **When confirming a `2→3` promotion:** surface any sibling Stage 3 RFCs ready
   for `3→4` freeze in the same decision window.

[Work through triage and epic choices with the user](../../stances/collaborative-grounding/SKILL.md "composition:load")
and [check for ideas or commitments the active plan has left out](../../stances/gap-reading/SKILL.md "composition:reference").

Keep scheduling in one place. `docs/rfcs/README.md` holds `Current Epic` (1–3
target transitions) and at most one `Next Epic`, rather than unbounded future
buckets or duplicated `epic:` frontmatter. When competing ideas require a
broader judgment about product direction, use
[Steer by Vision](../steer-by-vision/SKILL.md "composition:reference").

## Drive work through the current stage

Orient from `docs/rfcs/README.md` (and `docs/rfcs/INDEX.md` or a tool-provided
view of the corpus), then match the tactical method to what remains uncertain.

**In Stage 1 (`proposal → accepted`):** use
[Recon](../recon/SKILL.md "composition:reference") and small experiments to
settle the load-bearing `Unresolved Questions`. Use
[RFC Writing](../rfc-writing/SKILL.md "composition:load") (and
[RFC Author](../../../agents/rfc-author.agent.md "composition:reference") when
authoring or expanding from a coding chat) so the proposal's mental model,
running example, formal specification, and alternatives carry the clarity and
rigor of a strong Rust or Ember RFC.

**In Stage 2 (`accepted → available`):** use
[PER](../per-cycle/SKILL.md "composition:reference") to organize
implementation, explicit expectations, and independent review. Keep tactical
records such as recon notes, PER arcs, and execution plans in a trunk-friendly
space outside `docs/rfcs/` (`docs/per/`, issues, or pull requests). That lets
multiple participants coordinate behind feature flags on `main` without
long-lived branches or promotion diff noise. Distill negative evidence
(rejected alternatives and why) into `Rationale and Alternatives` as it is
learned.

**When Stage 2 breaks an agreed commitment:** local clarifications can update
the Stage 2 RFC directly. When implementation exposes a flaw that overturns an
agreed contract, keep the existing commitment visible while proposing the
revision. Pause dependent work and re-steer with the user, either confirming an
explicit amendment or demoting the RFC `2→1` for further design. Use
[RFC Writing](../rfc-writing/SKILL.md "composition:reference") to carry the
revised reasoning through the document.

For example, an accepted Stage 2 RFC commits to storing sync state in a single
per-user file. During PER execution, concurrent worktrees corrupt that file.
Rather than silently rewriting the Stage 2 prose to describe per-worktree
files, the implementer leaves the agreed section intact, notes the failure
evidence, and asks the user whether to amend the storage contract in Stage 2 or
demote `2→1` to explore locking versus per-worktree state.

**In Stage 3 (`available → recommended`):** evaluate real use, migration, and
integration with neighboring features. Verify whether the present-tense canon
written at `2→3` holds up in practice.

## Promote across a gate and freeze into canon

Before requesting any transition,
[compare what the work established against the gate's criteria](../../stances/hypothesis-evaluating/SKILL.md "composition:load").
Distinguish passing tests from observed use, present the readiness evidence, and
wait for explicit user confirmation.

Keep the two late-stage documentation jobs separate so Stage 3 does not become a
parking lot.

At **`2→3` (`accepted → available`)**, update the shared canon while
implementation context is hot. Distill the present-tense contract into
`docs/canon/` (or the repository's existing authoritative docs tree), scoped to
Reference and Subsystem Architecture in descriptive present tense ("the system
does…", not "we propose…"). Keep tutorials and how-to guides in user-facing
docs rather than mixing them into the architectural canon.

At **`3→4` (`available → recommended`)**, verify that real use matches
`docs/canon/`, making any factual corrections learned in Stage 3, and then
freeze the RFC body as an immutable historical rationale record. Check earlier
Stage 4 RFCs touched by the new capability
([gap-reading](../../stances/gap-reading/SKILL.md "composition:reference")).
Where the new design refines or replaces an older settled RFC, update only the
older RFC's frontmatter (`superseded_by:` or `amended_by:`) rather than
rewriting its historical prose.

## Repository mechanics, templates, and bootstrapping

Prefer the `rfc-flow` CLI whenever it is installed (`rfc-flow init`, `status`,
`new`, `promote`, `demote`, `withdraw`, `index`, `check`) so frontmatter,
numbering, `docs/rfcs/INDEX.md`, and Exo's live projection stay coherent by
construction. Run `rfc-flow check` after any RFC creation, transition, or
`docs/rfcs/README.md` update (and `exo3 view` or `exo3 workspace add` when
bootstrapping a repo you want to browse in the global Exo hub, even in RFC-only
mode).

Read [the RFC Flow reference](reference.md) when you need:

- the flat directory layout (`docs/rfcs/ideas/` + `docs/rfcs/XXXX-slug.md`),
  minimal YAML frontmatter, and permanent numbering rules,
- the full 5-stage lookup table and promotion, demotion, and withdrawal
  checklists,
- the progressive section spine (`0000-template.md`),
- the split between authored `docs/rfcs/README.md` and generated
  `docs/rfcs/INDEX.md` (plus the CLI seam),
- how to bootstrap a repository by documenting current reality in `docs/canon/`
  first rather than minting retroactive Stage 4 RFCs.
