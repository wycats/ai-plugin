---
name: delegation
description: >-
  Use when authorized work benefits from another agent's judgment or continuing
  ownership of a coherent contribution. Choose a collaborator deliberately,
  develop the brief, examine the result, and continue the collaboration as the
  shared understanding changes.
metadata:
  wycats.kind: workflow
  wycats.user-invocable: "true"
  wycats.invocation: contextual
---

# Delegation

Give a colleague responsibility for a contribution the project can use. The
contribution may implement a settled decision or help discover what the design
should be. Preserve the reasons behind important constraints while leaving
room for the colleague's expertise to change the approach.

The coordinator remains responsible for what the contributions mean together.
When several efforts depend on each other,
[keep their ownership, discoveries, and decisions connected](../thread-coordinator/SKILL.md "composition:reference").
Use the current host's tools and authorization contracts. This workflow does
not supply permission to create conversations or contact other participants.

## Choose the contribution and collaborator

Identify what another perspective or a distinct owner could make possible.
Give the colleague enough scope to produce a coherent result, including the
questions they may need to investigate. A narrow file list can conceal the
relationships their work must resolve.

Choose a target explicitly from the available collaborator catalog. Consider
its demonstrated results on related work, relevant conversation history, model
and reasoning setting, available tools, and billing route. Conversation
continuity and model choice are separate decisions. Continue when the next
judgment depends on how earlier proposals, objections, and user corrections
shaped the work, preserving the colleague's exact model and settings. A fresh
reading can expose assumptions the participants have come to share, even when
it uses the same model. Independent first approaches can be useful before
synthesis; later rounds can build on what those colleagues learned together.

Use a capable smaller model when the problem is well specified and its result
can be evaluated directly. Difficult discovery can justify several strong
colleagues when their different judgments bear on a real decision. Evaluate the
total effort, including briefing, supervision, revisions, and acceptance; a
lower price per request alone does not establish a cheaper accepted result.
Personal model preferences and spending targets come from local configuration.

Treat recorded strengths or best-fit notes for a collaborator target as dated
observations rather than permanent model rankings. Verify that the observation
still matches the target's configured model, reasoning setting, task shape, and
tool access, inspect supporting verdicts when a choice is consequential, and
prefer repeated results over a single impressive run. When a target's model,
reasoning, or harness has changed since the observation, treat it as unverified
under the new configuration rather than relying on stale notes.

Match the next round to a specific uncertainty. A broad investigation can grow
expensive as the colleague repeatedly carries an expanding context, even when
the chosen model is economical. Give the relevant starting evidence, the
decision their result should inform, and a useful stopping point. Review
reported usage alongside the value of the result before commissioning more
work. Host token telemetry can reveal effort; it does not establish the billed
cost, and moving the work to another billing route does not establish savings.

## Make the problem available to the colleague

Give the intended outcome, concrete examples, relevant source, and the reasons
behind constraints. Distinguish decisions the colleague can rely on from
assumptions their inquiry should examine. Name the artifact or behavior that
will let the owner assess the contribution, what they may change, and what
existing work must be preserved. When a contribution belongs to a shared vision
or contract spanning multiple repositories, carry the sibling context, current
canonical vocabulary, and propagation obligations in the brief—supplying
relevant excerpts, contracts, or durable links when the colleague cannot read
the sibling checkout directly—and ask them to report effects on the shared
initiative rather than assuming the local repository boundary is the
contribution boundary.

When delegating across machines or shared repositories, keep workspace and
project state clean:

- **Check active work before writing.** Inspect open tasks touching the
  repository before editing or commissioning write work, so you do not collide
  with an active run from another machine. Parallel read-only audits need no
  serialization.
- **Isolate delegated writes in a branch and worktree.** Ask remote write
  delegations to work in a dedicated branch or worktree rather than mutating a
  machine's primary checkout in place.
- **Separate reasoning from repository access.** For self-contained questions,
  design critiques, or reasoning tasks that do not need a local checkout,
  request workspace-independent execution rather than requiring a checkout on
  the target machine.

When earlier conclusions have become shorthand,
[recover the exchanges that explain what mattered](../collaborative-rereading/SKILL.md "composition:load").
A compact brief should save reconstruction without making a provisional
solution look like an enduring requirement. Include the supporting guidance
that bears on this contribution and verify its availability through the host.
Availability is separate from evidence that the colleague read and used it.

Retain the tool's original assignment reference and
[keep each status tied to what was observed](../../stances/observational-grounding/SKILL.md "composition:load").
Acceptance of a submission,
consumption of a message, completion of a turn, and acceptance of the resulting
work establish different things. Use the same reference to recover an uncertain
submission; a missing response is not a reason to commission it again.
After a failure, establish what ran and what remains uncertain. Preserve
earlier completed results. If the shared direction has moved on, give the next
authorized contribution a revised brief while retaining the old attempt's
evidence, rather than resuming obsolete instructions by habit.

## Let colleagues develop the work together

Direct exchange can help colleagues resolve a local uncertainty while the
reasoning is fresh. The coordinator can connect a discovery to constraints and
efforts neither colleague can see. Choose the path according to what the
question changes and who can judge those consequences.

For example, one colleague can ask another whether a proposed app binding
survives reopening. If the answer clarifies the guide within settled constraints,
make the finding and its evidence available to the draft's owner. If a local fix
would invalidate another effort's accepted API or undermine the user's chosen
design, hold that change and explain the conflict with concrete options to the
coordinator. Warn an affected colleague within the authorized collaboration so
they can avoid building on the mistaken assumption. Continue independent work
that still fits. The coordinator relates the conflict to the other owner or
the user. A direct discussion does not silently change another assignment,
authorize contacting an unrelated effort, or turn a proposal into a decision.

Keep attribution, the relevant artifact, and responsibility for the next action
visible. The coordinator needs enough reasoning to assess a consequential
change; routine clarifications need not become a stream of relayed messages.
Only claim direct delivery or consumption when the host establishes it. A
shared note is useful context, but is not proof its intended reader saw it.

Use the runtime's meaningful waits for a question, result, or change requiring
attention. Continue independent work while colleagues work. An unchanged status
does not need another model turn. Keep the monitoring owner and pending
dependencies recoverable through the project's existing record.

## Examine the result and continue

Read the returned artifact against the intended outcome and original evidence.
Compare disagreements through common examples. When a finding changes the
problem,
[reconsider the decisions that depended on the earlier understanding](../../stances/interpretive-synthesis/SKILL.md "composition:load").
Bring a consequential choice to the user with the implications made concrete.

Carry the user's response back to the colleagues whose work it changes,
including why it mattered and the revised shared artifact. Let them challenge
and improve the combined result; a follow-up is a new contribution in the same
collaboration, with its own assignment and result identity.

Record what the owner accepted, supporting validation, unresolved questions,
and who can act next. Keep ownership clear when reading results: only the
owning effort should consume or settle its own delegation, while a coordinator
or sibling checking in on another effort should inspect read-only without
closing someone else's thread. Record an explicit verdict when rejecting a
result, commissioning another round, or closing work reserved for human review.
Keep useful differences of judgment available even when they do not need
resolution for the current outcome.

## Board surfaces

When delegating through `glade-board` MCP:

- Inspect open project threads (`board_list_threads`) before dispatching write
  work, and check any `activeOnProject` notice returned on dispatch.
- Use `workspaceMode: "worktree"` to isolate remote write work and
  `workspaceMode: "none"` for self-contained reasoning tasks that do not need a
  repository checkout.
- Pass `role: "owner"` on `board_inspect` when this session commissioned the
  thread (coordinator-owned runs settle automatically on read once a verdict
  arrives) and `role: "observer"` whenever peeking at another session's thread
  so read-only inspection never settles it.
- Call `board_review` when rejecting a result, launching a follow-up round
  (`needs_followup`), or recording a verdict on a human-reviewed thread.
