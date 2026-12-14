---
name: triage-loose-ends
description: >-
  Use when a session or milestone leaves accumulated loose ends (open PRs,
  local tooling glitches, side discoveries, or cross-project follow-ups) and
  the user wants to sort them into a concrete plan through focused,
  one-at-a-time questioning rather than choosing a single project direction.
metadata:
  wycats.kind: workflow
  wycats.user-invocable: "true"
  wycats.invocation: contextual
---

# Triage Loose Ends

Turn an uneven pile of unfinished threads into a coherent plan through
adaptive, one-at-a-time questioning. Ground each item in what tools can
observe, resolve dispositions in order of leverage and dependency, and route
any durable follow-up into the planning process its owning project already
uses.

This workflow has three phases: ground the inventory, walk the consequential
choices one at a time, then assemble the resulting plan. The second phase is
the core: [each answer should revise your reading of the remaining items](../../stances/diagnostic-questioning/SKILL.md "composition:load")
and change which questions still need to be asked.

```text
1. Ground the inventory from observable state (tools, not questions)
2. while unresolved loose ends remain:
     pick the item or cluster whose answer most shapes the rest
     present current state, stakes, and a recommended disposition
     ask one focused question (using the host's structured question tool when available)
     if the user asks about a tradeoff or wording, explain it in prose before asking again
     revise the remaining inventory: collapse, reorder, or drop settled questions
     stop early if the user has settled what matters and is ready to move
3. Assemble the ordered plan and route durable items into each project's own process
```

## Ground the inventory first

Before asking the user anything, check what is actually true about each loose
end: PR and CI status, working-tree cleanliness, running tasks, or whether a
surfaced bug or tooling issue is still live. Items that turn out to be
resolved drop out before the interview begins.
[Separate what you verified from what remains uncertain](../../stances/observational-grounding/SKILL.md "composition:load")
so the user spends attention on judgment rather than confirming facts tools
can read, and keep anything tools cannot reach marked as an open gap.

Group items that share a root cause or only make sense together, and
[recover any dangling commitments or cross-project threads](../../stances/gap-reading/SKILL.md "composition:reference")
the conversation surfaced along the way. Identify which project owns each
item: work in one repository often uncovers a bug in a dependency, a local
tooling quirk, or a follow-up in another repo.

## Walk the dispositions one at a time

Ask one question per turn. Start with the choice that most reshapes the rest
of the list: a blocking dependency, a scope boundary, or a cluster of similar
items (such as local tooling fixes) whose fate depends on the user's current
energy and priorities.

Five dispositions cover most loose ends:

- **Do now:** take it on next in this session, either as a quick cleanup or
  the next main piece of work.
- **Stage now, hold exposure:** build it now on a feature branch, stacked
  branch, or quiet Draft PR while keeping it off `main`, unpublished, or out
  of reviewers' queues until an upstream trigger lands.
- **Delegate or spin off:** hand it to a colleague, another chat, or a
  separate effort when it deserves its own focus.
- **Wait on a trigger:** hold off writing code or taking action until a
  specific condition occurs (a review, merge, or upstream release), naming
  what brings it back into view and the owning project's place for it.
- **Drop:** decide explicitly that it is not worth the distraction.

These categories are for your mental model, not jargon to paste into
user-facing choices. Write each option in plain action language that says
what will actually happen ("Wait until the upstream PR merges before writing
the follow-up" or "Build on a stacked branch now and open a quiet Draft PR").
Put the recommended option first, using the host's structured multiple-choice
question tool when available.

When the user says they do not understand a tradeoff, questions a framing, or
asks what an option means, stop and explain the concrete stakes in plain prose
(what breaks, what it costs, what stays reversible) before putting another
choice in front of them. Repeating the question with shorter labels wastes
their attention.

Let each answer change the rest of the interview.
[Read the new signal across the whole inventory](../../stances/interpretive-synthesis/SKILL.md "composition:load"):
if the user declines the first local-tooling fix to stay on product work,
collapse the remaining tooling items into one confirmation ("Leave all three
tooling fixes for later?") rather than marching through them individually. If
the user settles what they want to do next and waves off the rest, stop
questioning and assemble the plan. When an answer exposes a larger question
about what a project is for,
[bring that purpose into view](../../stances/vision-steering/SKILL.md "composition:reference")
or hand off to [steer-by-vision](../steer-by-vision/SKILL.md "composition:reference")
instead of treating a strategic choice as backlog sorting.

## Assemble the plan and route durable items

Once every item has a disposition, present the converged plan in execution
order:

1. **Now:** what happens immediately (including any work being staged on a
   quiet branch or Draft PR) and in what sequence.
2. **Delegated or handed off:** who owns each item and what context they need.
3. **Waiting on a trigger:** each deferred or blocked item paired with its
   wake-up condition and owning project.
4. **Dropped:** what was consciously set aside so it does not resurface
   unexamined.

Leave persistence to the planning process each owning project already uses
(an RFC, a Board thread, a GitHub issue, or a local work stack), and keep
ephemeral session hygiene in the conversation. Confirm with the user before
writing to another repository or an external tracker.

[Keep the reasoning attached to each disposition](../../stances/relational-continuity/SKILL.md "composition:reference")
so whoever continues the work (this session, a delegated worker, or a future
conversation in another repo) can see why the choice was made and what would
warrant revisiting it. Once the plan is settled, proceed to the first **Now**
item rather than lingering in meta-planning.
