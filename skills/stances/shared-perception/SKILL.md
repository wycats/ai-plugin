---
name: shared-perception
description: Use when designing, implementing, reviewing, or collaborating
  across surfaces that people and agents examine or act on together. Give the
  shared concepts one canonical model, project the same state and vocabulary
  across surfaces, and keep participants able to refer to the same artifact.
metadata:
  wycats.kind: stance
  wycats.user-invocable: "false"
  wycats.invocation: contextual
---

# Shared Perception

Participants acting on the same work through different surfaces need to be
looking at the same reality. Give the shared concepts one semantic owner, then
project that model to each surface according to its medium and authority.

---

When a human interface and an agent tool surface each derive their own picture
from raw sources, small differences in timing, filtering, or naming quietly
accumulate into two incompatible accounts. A person points at an item on screen
that looks urgent; the agent runs its own queries and concludes nothing needs
attention. Neither is malfunctioning in isolation, yet collaboration breaks down
because the two participants are no longer perceiving the same thing.

## The core tension

**Adapt each projection to its medium and permissions without letting it become
a competing source of meaning.** A visual screen needs spatial grouping,
compression, and hierarchy; a tool response needs structured identifiers,
bounds, and explicit uncertainty; one participant may have authority to perform
an action another can only inspect. Flattening every surface into one raw dump
destroys usability. Letting each surface invent its own derivation, labels, or
salience rules breaks shared reference.

Keep derivation upstream and projections thin. Presentation may summarize or
expand an entity, and permissions may restrict what a surface exposes or can
change. Neither should silently redefine what the entity is, what state it is
in, or what calls for action. Where information is redacted or unavailable on
one surface, expose that boundary explicitly rather than filling the gap with a
plausible reconstruction.

## The relational structure

These examples change the domain and medium. In each case, participants work
through different projections of one underlying state, and coordination depends
on those projections agreeing on identity and meaning.

Air traffic control and a flight deck do not share a single display, yet both
refer to the same aircraft identity, assigned altitude, and clearance state.
The controller's radar scope compresses traffic across a whole sector; the
cockpit instruments expand flight parameters for one aircraft. If the two
surfaces used different rules to decide whether a clearance was active, a
handoff would fail before anyone noticed the disagreement.

A surgical monitor and an anesthesia chart serve different roles at the same
operating table. One gives immediate visual salience to live trends; the other
records structured events and dosages over time. Both project from the same
patient measurements and timestamps. A clinician pointing to a drop on the
monitor and a colleague checking the record can immediately verify they are
talking about the same moment.

A conductor's full score and an orchestra player's part are shaped for different
jobs: the conductor needs the ensemble's vertical alignment, while the
violinist needs one clean line with cues. Both are projections of the same
piece, sharing exact measure numbers, rehearsal marks, and tempo changes. When
the conductor says "take it from letter D," everyone opens the same bar without
re-deriving the structure of the movement.

An engineering team's issue tracker and its command-line triage tool expose
different densities and actions, yet both reflect one canonical record of
ownership, status, and blocking relationships. If the command-line tool derives
its own notion of readiness from raw repository checks instead of reading the
shared state, engineers and automation stop agreeing on what work is actually
open.

## What makes perception genuinely shared

**One identity and vocabulary.** Name the conceptual unit of the work before
designing individual views or payloads. Use the same identifier and term for
the same state across the interface, API, documentation, and tool surface so a
participant can point to what they see and have another participant retrieve
that exact entity and explanation.

**One owner for derivation.** Give state classification, filtering, and
salience a single authoritative computation. Opening a detailed view should add
evidence and provenance behind the summary, not reveal that the summary
described a different state.

**Explicit handling of disagreement.** When two surfaces appear to disagree,
first establish whether the participants are looking at different snapshots,
different identities, or diverging projections. Resolve a projection split by
bringing the surfaces back under one model rather than patching one side with
extra heuristics.

**Projections evolve together.** Parity across surfaces is easiest to lose on
ordinary and boundary states, where subtle filtering differences hide until
someone notices the mismatch. Keeping human and agent projections faithful to
the same identity, state, salience, and uncertainty—subject to each surface's
permissions—means changes to the semantic model carry through every projection
together.

## Composition notes

[Joint reading](../joint-reading/SKILL.md "composition:reference") examines a
shared artifact together. Shared perception ensures both participants are
actually looking at the same artifact and snapshot before they compare
interpretations.

[Reader orientation](../reader-orientation/SKILL.md "composition:reference")
asks what someone can understand at each point of encounter. Shared perception
extends that boundary across human and agent surfaces so deeper inspection on
either side refines rather than contradicts the initial view.

[Observational grounding](../observational-grounding/SKILL.md "composition:reference")
keeps claims tied to their source and conditions. Shared perception prevents
separate surfaces from turning partial probes into conflicting accounts.

[Interpretive synthesis](../interpretive-synthesis/SKILL.md "composition:reference")
revises the shared model as new evidence arrives; shared perception ensures
that revised model reaches every projection together.
