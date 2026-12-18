# RFC Flow Reference

Lookup mechanics for repositories using [RFC Flow](SKILL.md). Keep the main
workflow focused on steering judgments and tensions; consult this file when
scaffolding a repository, promoting/demoting an RFC, or wiring CLI/hook tooling.

## Directory layout

```text
docs/
  canon/                        # Shared descriptive truth (Reference + Subsystem Architecture)
    README.md                   #   (or adopt the repo's existing authoritative docs tree)
    <domain-or-subsystem>.md
  per/                          # Trunk-friendly tactical records (recon, PER arcs, plans)
  rfcs/
    README.md                   # Authored: Current Epic, optional Next Epic, Architecture Map
    INDEX.md                    # Generated pure output: stage-grouped listing for GitHub browsing
    0000-template.md            # Progressive RFC template
    ideas/                      # Stage 0 only: unnumbered slugs (e.g. my-idea.md)
      my-idea.md
    0001-example-feature.md     # Permanent flat path from Stage 1 through Stage 4 / Withdrawn
    0002-active-contract.md
```

### Rules of the tree

- **Flat permanent paths from Stage 1 onward.** Numbered RFCs live directly in
  `docs/rfcs/XXXX-slug.md` and never move across stage directories. Relative
  links from `docs/canon/`, sibling RFCs, pull requests, and commit messages
  stay valid permanently.
- **Single source of truth for stage.** For numbered RFCs, YAML frontmatter
  `stage:` is the sole authority (`proposal`, `accepted`, `available`,
  `recommended`, `withdrawn`). Unnumbered Stage 0 ideas live in
  `docs/rfcs/ideas/<slug>.md` and move once on confirmed `0→1` promotion.
- **Numbering.** On confirmed `0→1` promotion, assign the next unused 4-digit
  number across `docs/rfcs/XXXX-*.md` (or, in an OSS repository with concurrent
  external RFC pull requests, assign the PR number at acceptance/merge to avoid
  counter collisions). That number never changes afterward.
- **Trunk-friendly tactical work.** Keep recon notes, PER arcs, and execution
  plans in `docs/per/` (or PRs/issues) linked to the RFC rather than inside
  `docs/rfcs/` or on long-lived branches. This supports trunk-based development
  and feature-flagged collaboration on `main` without polluting RFC promotion
  diffs. Distill negative evidence (rejected alternatives and why) into the
  RFC's `Rationale and Alternatives` as it is learned.

## Minimal frontmatter

Keep frontmatter minimal and non-redundant (the H1 owns the title; git owns the
timestamp; `docs/rfcs/README.md` owns the current epic):

```yaml
---
stage: proposal               # proposal | accepted | available | recommended | withdrawn
superseded_by: ""             # Optional: e.g. "0014" when replaced by a later RFC
amended_by: []                # Optional: e.g. ["0019"] when refined by a later RFC
---
```

For `docs/rfcs/ideas/<slug>.md` (Stage 0), frontmatter is optional (`stage: idea`
if included). For `stage: withdrawn`, add a brief `## Withdrawal Note` near the
top explaining why the idea was dropped or what replaced it.

## Stage lookup table

| Stage | Frontmatter / Path | Commitment | Work in this stage | Gate to advance (human-confirmed) |
| --- | --- | --- | --- | --- |
| **0: Idea** | `docs/rfcs/ideas/<slug>.md` | Worth remembering, not yet worth investing in. | Rough problem framing, sketches, triage against vision and WIP caps. | **Vision steering (`0→1`):** problem matters now; assign 4-digit ID in `docs/rfcs/XXXX-slug.md`, set `stage: proposal`. |
| **1: Proposal** | `stage: proposal` | We are solving this problem; find the right design. | Recon, small experiments, alternatives, resolving load-bearing open questions, drafting guide & reference sections. | **Design steering (`1→2`):** commit to the design shape; set `stage: accepted`. |
| **2: Accepted** | `stage: accepted` | Active contract being implemented. | PER cycles, feature-flagged work on `main`, tests, dogfooding. Clarifications revise the RFC; broken commitments trigger re-steering. | **Readiness steering (`2→3`):** code matches revised design, verification passes, and `docs/canon/` is updated; set `stage: available`. |
| **3: Available** | `stage: available` | Built, documented, and usable; observing real use. | Real usage, migration, integration with neighboring features, checking canon accuracy. | **Stabilization steering (`3→4`):** real use confirms canon; freeze RFC body, set `stage: recommended`, add `superseded_by:`/`amended_by:` on affected Stage 4 RFCs. |
| **4: Recommended** | `stage: recommended` | Settled practice. | No active work. `docs/canon/` owns everyday truth; RFC body is immutable rationale. | — |
| **Withdrawn** | `stage: withdrawn` | Dropped or superseded before Stage 4. | None; preserved so dead ends are not rediscovered. | — |

## Transition checklist (after user confirmation)

### Promoting forward (`0→1`, `1→2`, `2→3`, `3→4`)

1. **Update the RFC** so prose, open questions, and frontmatter `stage:` reflect
   what the completed stage established.
2. **On `0→1` only:** move `docs/rfcs/ideas/<slug>.md` to
   `docs/rfcs/XXXX-<slug>.md` with `stage: proposal`. (Later promotions edit
   `stage:` in place—no file moves.)
3. **On `2→3`:** update `docs/canon/` (Reference + Subsystem Architecture) in
   present tense while implementation context is hot, and surface any sibling
   Stage 3 RFCs ready for `3→4` freeze.
4. **On `3→4`:** confirm `docs/canon/` matches observed use, freeze the RFC
   body, and add `superseded_by:` / `amended_by:` frontmatter pointers to any
   earlier Stage 4 RFCs affected (do not rewrite their historical prose).
5. **Update orientation:** update `Current Epic` / `Architecture Map` in
   `docs/rfcs/README.md`, and regenerate `docs/rfcs/INDEX.md` if a CLI or hook
   is configured.

### Re-steering / demoting (`2→1`) or withdrawing (`→ withdrawn`)

- **Amendment in Stage 2:** keep the previously agreed commitment visible while
  proposing the change; once confirmed by the user, update the contract and
  record a brief `## Amendments` note explaining what changed and why.
- **Demotion (`2→1`):** set `stage: proposal`, record why the agreed contract
  could not hold in `Unresolved Questions` / `Rationale and Alternatives`, and
  pause dependent implementation.
- **Withdrawal:** set `stage: withdrawn` (or remove/archive a Stage 0 idea with
  a withdrawal note if it had meaningful exploration) and add `## Withdrawal
  Note` near the top.

## Progressive RFC template (`0000-template.md`)

The section spine draws on Rust and Ember RFCs and grows progressively across
stages rather than demanding empty placeholders up front. Expect this spine to
evolve as the project learns what helps its readers.

```markdown
---
stage: idea
---

# RFC: [Title]

## Summary

One paragraph explaining the change and what it makes possible.

## Motivation

Who encounters the problem, what they are trying to do, and where current
approaches fall short. (Required from Stage 0.)

## Guide-Level Explanation

Explain the proposal as if teaching it to someone who will use or extend the
system. Lead with concrete examples and the mental model before machinery.
(Develop in Stage 1.)

## Reference-Level Explanation

Precise contracts, interfaces, invariants, edge cases, and failure semantics
needed to implement and verify the design. (Required before Stage 2; revise as
implementation teaches you more.)

## Drawbacks

Costs, complexity, or tradeoffs the project is accepting by doing this.
(Required before Stage 2.)

## Rationale and Alternatives

Why this design over plausible alternatives, rejected approaches and negative
evidence from spikes/implementation, and what happens if we do nothing.
(Develop in Stage 1; keep current through Stage 2.)

## Prior Art

Relevant systems, conventions, or earlier attempts that inform the design.
(Optional; include when it sharpens the choice.)

## Unresolved Questions

- Load-bearing questions that must be settled before Stage 2 (Design Steering).
- Details implementation can settle during Stage 2.
- Questions that require real-use observation in Stage 3.

## Future Possibilities

Natural extensions explicitly left out of scope for this RFC.
```

## Authored map vs. generated index (and the `rfc-flow` CLI)

Separate **authored orientation** from **derived listings**:

- **`docs/rfcs/README.md` (authored)** uses two lightweight Markdown conventions
  so both humans and Exo / `rfc-flow` can project the repository without
  extra metadata files:
  1. **`## Current Epic: <Title>`:** 1–3 bullets, each linking a relative RFC
     path (`[0001-slug.md](0001-slug.md)` or `[ideas/slug.md](ideas/slug.md)`),
     an optional target stage (`available → recommended`, `0→1→2`, or
     `-> accepted`), and an optional readiness note after `—` (surfaced verbatim
     in Exo's Current Epic and RFC preview):
     ```markdown
     ## Current Epic: Repo-Native Flow

     - **RFC 0001 (`available → recommended`):** [0001-rfc-flow-cli.md](0001-rfc-flow-cli.md)
       — observe real use across two repositories before freezing at Stage 4.
     ```
  2. **`## Next Epic` (optional):** at most one queued upcoming arc, bounded by
     the Stage 0 WIP cap so it does not turn into an unbounded backlog.
  3. **`## Architecture Map`:** `### <Area Name>` subheadings containing bullets
     with relative links to the RFCs in that subsystem (`[...](0001-slug.md)` or
     `[...](ideas/slug.md)`). Linking the RFC files directly under `###` areas
     drives Exo's **By area** grouping automatically—avoid prose-only headings
     with zero linked RFCs. `rfc-flow check` validates both `## Current Epic`
     and `## Architecture Map` links (ignoring HTML comments outside code fences).
- **`docs/rfcs/INDEX.md` (generated pure output)** lists all RFCs grouped by
  `stage:` (and `ideas/`) so the corpus can be browsed directly on GitHub
  without cloning or installing a tool. Always regenerate it with
  `rfc-flow index` rather than hand-editing tables (or set
  `manage_index = false` in `docs/rfcs/config.toml` if the repo already
  generates `INDEX.md` via an external tool such as `cargo xtask`).
- **Using the `rfc-flow` CLI (preferred whenever installed):**
  ```sh
  rfc-flow init                           # scaffold docs/rfcs/ + docs/canon/
  rfc-flow status                         # stage counts, WIP caps, stale Stage 3s
  rfc-flow new <slug> --title "<Title>"   # create Stage 0 idea with valid frontmatter
  rfc-flow promote <id|slug> [--to <st>]  # explicit transition + regenerates INDEX.md
  rfc-flow check                          # verify frontmatter, IDs, links, and INDEX.md
  ```
  If `rfc-flow` is not installed on a machine, fall back to `rg '^stage:' docs/rfcs/`
  and keep the exact YAML frontmatter (`---\nstage: <stage>\n---`) and `README.md`
  conventions above so the corpus remains valid when checked later.

## Bootstrapping a repository

When adopting RFC Flow in a new or existing repository (so it is immediately
coherent with both `rfc-flow check` and Exo's live view, even in RFC-only
mode):

1. **Run `rfc-flow init`** (or create `docs/rfcs/` with `README.md`,
   `0000-template.md`, `ideas/`, `INDEX.md`, and `docs/canon/README.md`). Never
   omit YAML `stage:` frontmatter on numbered `XXXX-*.md` files—Markdown
   `- **Status:** ...` lines are ignored by `rfc-flow`.
2. **Establish the canon directory:** link `docs/rfcs/README.md` to `docs/canon/`
   (or set `canon_dir` in `docs/rfcs/config.toml` if the repo already has an
   authoritative docs tree; add `manage_index = false` if another tool owns
   `INDEX.md`).
3. **Document current reality in the canon, not fake backfill RFCs:** for an
   existing codebase, write concise present-tense domain summaries in
   `docs/canon/` describing how the system works today. Reserve `docs/rfcs/` for
   real decisions moving forward.
4. **Seed the first epic and map:** capture immediate durable design questions
   with `rfc-flow new <slug>`, record 1–3 target transitions under
   `## Current Epic:` (with `→ <stage>` and `— <readiness note>`), and link
   active/settled RFCs under `### <Area>` headings in `## Architecture Map`.
5. **Verify and register:** run `rfc-flow check` (must exit `0`) and run
   `exo3 view` (or `exo3 workspace add`) so the repo appears immediately in the
   global Exo hub (`https://<slug>.exo.localhost/` behind `locald`, in RFC-only
   mode until `exo3 init` is ever run).
