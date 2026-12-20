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

Numbered RFCs live at flat permanent paths directly under `docs/rfcs/XXXX-slug.md` from Stage 1 onward and never move across stage directories, so relative links from `docs/canon/`, sibling RFCs, pull requests, and commit messages remain valid permanently. For every numbered RFC, YAML frontmatter `stage:` is the single source of truth (`proposal`, `accepted`, `available`, `recommended`, `withdrawn`). Unnumbered Stage 0 ideas live in `docs/rfcs/ideas/<slug>.md` and move once on confirmed `0→1` promotion, receiving the next unused 4-digit number across `docs/rfcs/XXXX-*.md` (or, in an OSS repository with concurrent external RFC pull requests, the PR number at acceptance/merge to avoid counter collisions); that number never changes afterward.

Tactical execution records stay out of `docs/rfcs/`. Keep recon notes, PER arcs, and execution plans in `docs/per/` (or PRs and issues) linked to the RFC rather than inside `docs/rfcs/` or on long-lived branches, so trunk-based development and feature-flagged collaboration on `main` do not pollute RFC promotion diffs. Distill negative evidence—rejected alternatives and why they failed—into the RFC's `Rationale and Alternatives` as it is learned.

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
| **0: Idea** | `docs/rfcs/ideas/<slug>.md` | Worth remembering, not yet worth investing in. | Compact problem-and-model note (lived snag, core split, rough shape, open questions) and triage against vision and WIP caps. | **Vision steering (`0→1`):** problem matters now; assign 4-digit ID in `docs/rfcs/XXXX-slug.md`, set `stage: proposal`, and expand the note into a full Stage 1 design essay and proposal. |
| **1: Proposal** | `stage: proposal` | We are solving this problem; find the right design. | Recon, small experiments, alternatives, resolving load-bearing open questions, refining the guide and reference sections. | **Design steering (`1→2`):** commit to the design shape; set `stage: accepted`. |
| **2: Accepted** | `stage: accepted` | Active contract being implemented. | PER cycles, feature-flagged work on `main`, tests, dogfooding. Clarifications revise the RFC; broken commitments trigger re-steering. | **Readiness steering (`2→3`):** code matches revised design, verification passes, and `docs/canon/` is updated; set `stage: available`. |
| **3: Available** | `stage: available` | Built, documented, and usable; observing real use. | Real usage, migration, integration with neighboring features, checking canon accuracy. | **Stabilization steering (`3→4`):** real use confirms canon; freeze RFC body, set `stage: recommended`, add `superseded_by:`/`amended_by:` on affected Stage 4 RFCs. |
| **4: Recommended** | `stage: recommended` | Settled practice. | No active work. `docs/canon/` owns everyday truth; RFC body is immutable rationale. | — |
| **Withdrawn** | `stage: withdrawn` | Dropped or superseded before Stage 4. | None; preserved so dead ends are not rediscovered. | — |

## Transition checklist (after user confirmation)

### Promoting forward (`0→1`, `1→2`, `2→3`, `3→4`)

Every confirmed promotion starts by updating the RFC so its prose, open questions, and frontmatter `stage:` reflect what the completed stage established. On `0→1` only, move `docs/rfcs/ideas/<slug>.md` to `docs/rfcs/XXXX-<slug>.md` with `stage: proposal` and expand the compact Stage 0 note into a full Stage 1 proposal through `rfc-writing` (or `rfc-author`), so no bare idea sketch sits numbered at `stage: proposal`. Later promotions edit `stage:` in place without moving the file.

At `2→3`, update `docs/canon/` (Reference and Subsystem Architecture) in present tense while implementation context is still hot, and surface any sibling Stage 3 RFCs ready for `3→4` freeze. At `3→4`, confirm `docs/canon/` matches observed use, freeze the RFC body, and add `superseded_by:` or `amended_by:` frontmatter pointers to any earlier Stage 4 RFCs affected without rewriting their historical prose. Finish every promotion by updating `Current Epic` and `Architecture Map` in `docs/rfcs/README.md`, then regenerating `docs/rfcs/INDEX.md` if a CLI or hook is configured.

### Re-steering, demoting (`2→1`), or withdrawing (`→ withdrawn`)

When an amendment surfaces during Stage 2, keep the previously agreed commitment visible while proposing the change; once confirmed by the user, update the contract and record a brief `## Amendments` note explaining what changed and why. If the agreed contract cannot hold, demote `2→1` by setting `stage: proposal`, recording why in `Unresolved Questions` and `Rationale and Alternatives`, and pausing dependent implementation. When an idea or proposal is dropped, withdraw it by setting `stage: withdrawn` (or removing/archiving a Stage 0 idea with a withdrawal note if it saw meaningful exploration) and adding a `## Withdrawal Note` near the top.

## Stage 0 notes vs. the Stage 1+ template (`0000-template.md`)

Stage 0 ideas under `docs/rfcs/ideas/<slug>.md` do not use the full proposal template. Keep a Stage 0 file to a tight problem-and-model note covering the lived snag, the core conceptual split, the rough shape of the direction, and the open questions that would have to be answered if the project invests.

Once an idea passes `0→1` Vision Steering, expand it into the full Stage 1+ proposal spine below (`docs/rfcs/0000-template.md`), modeled on Rust and Ember RFCs. Expect this spine to evolve as the project learns what helps its readers.

```markdown
---
stage: proposal
---

# RFC: [Title]

## Summary

One or two paragraphs explaining the change and what it makes possible. When
the RFC has a visible surface (API, syntax, CLI, config), include a short
concrete example or Before → After comparison right here.

## Motivation

Walk the reader through the lived problem, who encounters it, and why current
approaches fall short.

## Guide-Level Explanation

Teach the proposal to someone who will use or extend the system. Lead with the
mental model and walk through a concrete running scenario before introducing
formal machinery.

## Reference-Level Explanation

State the exact contracts, interfaces, invariants, edge cases, and failure
semantics needed to implement and verify the design, organized by semantic
concept. Move exhaustive matrices or edge-case proofs to labeled Appendices when
they would weigh down a first read.

## Drawbacks

State the costs, complexity, or tradeoffs the project is accepting by doing
this.

## Rationale and Alternatives

Explain why this design beats the strongest competing alternatives, distill
negative evidence from spikes or implementation, and note the impact of doing
nothing.

## Prior Art

Discuss relevant systems, conventions, or earlier attempts that inform the
design when they sharpen the choice.

## Unresolved Questions

Distinguish load-bearing questions that must be settled before Stage 2 (Design
Steering), details implementation can settle during Stage 2, and questions that
require real-use observation in Stage 3.

## Future Possibilities

Note natural extensions explicitly left out of scope for this RFC.
```

## Authored map vs. generated index (and the `rfc-flow` CLI)

Keep authored orientation separate from derived listings. `docs/rfcs/README.md` is authored by hand and follows three lightweight Markdown conventions so both humans and Exo / `rfc-flow` can project the repository without extra metadata files.

Under `## Current Epic: <Title>`, list 1–3 bullets, each linking a relative RFC path (`[0001-slug.md](0001-slug.md)` or `[ideas/slug.md](ideas/slug.md)`), an optional target stage (`available → recommended`, `0→1→2`, or `-> accepted`), and an optional readiness note after `—` (surfaced verbatim in Exo's Current Epic and RFC preview):

```markdown
## Current Epic: Repo-Native Flow

- **RFC 0001 (`available → recommended`):** [0001-rfc-flow-cli.md](0001-rfc-flow-cli.md)
  — observe real use across two repositories before freezing at Stage 4.
```

An optional `## Next Epic` section holds at most one queued upcoming arc, bounded by the Stage 0 WIP cap so it does not turn into an unbounded backlog. Below that, `## Architecture Map` groups linked RFCs under `### <Area Name>` subheadings using relative links (`[...](0001-slug.md)` or `[...](ideas/slug.md)`). Linking the RFC files directly under `###` areas drives Exo's **By area** grouping automatically, so avoid prose-only headings with zero linked RFCs. `rfc-flow check` validates both `## Current Epic` and `## Architecture Map` links while ignoring HTML comments outside code fences.

`docs/rfcs/INDEX.md` is a generated pure output listing all RFCs grouped by `stage:` (and `ideas/`) so the corpus can be browsed directly on GitHub without cloning or installing a tool. Always regenerate it with `rfc-flow index` rather than hand-editing tables, or set `manage_index = false` in `docs/rfcs/config.toml` if the repository already generates `INDEX.md` via an external tool such as `cargo xtask`.

Prefer the `rfc-flow` CLI whenever it is installed:

```sh
rfc-flow init                           # scaffold docs/rfcs/ + docs/canon/
rfc-flow status                         # stage counts, WIP caps, stale Stage 3s
rfc-flow new <slug> --title "<Title>"   # create Stage 0 idea with valid frontmatter
rfc-flow promote <id|slug> [--to <st>]  # explicit transition + regenerates INDEX.md
rfc-flow check                          # verify frontmatter, IDs, links, and INDEX.md
```

If `rfc-flow` is not installed on a machine, fall back to `rg '^stage:' docs/rfcs/` and preserve the exact YAML frontmatter (`---\nstage: <stage>\n---`) and `README.md` conventions above so the corpus validates cleanly when checked later.

## Bootstrapping a repository

When adopting RFC Flow in a new or existing repository so it is immediately coherent with both `rfc-flow check` and Exo's live view (even in RFC-only mode), start by running `rfc-flow init` (or creating `docs/rfcs/` with `README.md`, `0000-template.md`, `ideas/`, `INDEX.md`, and `docs/canon/README.md`). Never omit YAML `stage:` frontmatter on numbered `XXXX-*.md` files, because Markdown `- **Status:** ...` lines are ignored by `rfc-flow`.

Next, establish the canon directory by linking `docs/rfcs/README.md` to `docs/canon/` (or setting `canon_dir` in `docs/rfcs/config.toml` if the repository already has an authoritative docs tree, and adding `manage_index = false` if another tool owns `INDEX.md`). For an existing codebase, document current reality as concise present-tense domain summaries in `docs/canon/` rather than writing fake backfill RFCs; reserve `docs/rfcs/` for real decisions moving forward.

Finally, seed the first epic and map: capture immediate durable design questions with `rfc-flow new <slug>`, record 1–3 target transitions under `## Current Epic:` (with `→ <stage>` and `— <readiness note>`), and link active or settled RFCs under `### <Area>` headings in `## Architecture Map`. Finish by running `rfc-flow check` (which must exit `0`) and registering the repo with `exo3 view` (or `exo3 workspace add`) so it appears immediately in the global Exo hub (`https://<slug>.exo.localhost/` behind `locald`, in RFC-only mode until `exo3 init` is ever run).
