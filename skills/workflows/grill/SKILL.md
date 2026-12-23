---
name: grill
description: >-
  Use when pressure-testing, interviewing through, or grilling an idea, plan,
  RFC, draft, PR, or existing design, or untangling an active decision on the
  table into meaningful questions (including when routed from a host interview
  command such as /grill-me or plan-mode questioning). Grounds in observable
  state first, surfaces load-bearing tensions with adaptive posture, asks
  high-leverage questions one at a time, and stops at the load-bearing boundary
  with grounded working defaults.
metadata:
  wycats.kind: workflow
  wycats.user-invocable: "true"
  wycats.invocation: contextual
---

# Grill

Surface the consequential tensions hiding inside an idea, plan, draft, PR, or
existing design, and ask pointed, leverage-ordered questions that help the user
discover or sharpen their judgment on what actually matters. Ground in
observable reality first, adapt the grilling posture to what is in front of
you, and stop once the load-bearing choices are settled.

This workflow has three phases: ground and surface what is at stake, run an
adaptive one-question-at-a-time grill, then close by separating committed
decisions from lightly held working defaults. The middle phase is the core:
[let each answer reshape what remains worth asking](../../stances/diagnostic-questioning/SKILL.md "composition:load")
and [give emerging intuitions room to become clear](../../stances/socratic-elicitation/SKILL.md "composition:load")
before locking them into choices.

```text
1. Ground and surface what is at stake
   Inspect observable state; separate settled facts from real choices and dissolve false tradeoffs
   For a draft, PR, or murky space: open with a brief map of the key tensions before Q1
2. while load-bearing tensions remain (holding file edits until the grill converges):
     pick the highest-leverage unresolved question (one axis per turn)
     adapt posture to the material (illuminate, stress-test, or extract constraints)
     stage the stakes briefly in visible prose, then ask via structured card or open prose reaction
     if the user hesitates, asks "why?", or questions a framing:
       reply in plain prose without a structured card before asking again
     if the user accepts your recommendation several turns in a row:
       check whether you crossed below the load-bearing line; jump to the next real tension or wrap up
     re-rank, collapse, or drop remaining questions based on what the answer changed
3. Close at the load-bearing boundary
   Ground each working default and confirm it stays local and cheap to revisit (surface-leaking or hard-to-reverse choices belong in step 2)
   Separate Decisions (active commitments with reasoning) from Working defaults (lightly held bets — including provisional mid-grill accepts — kept to one scannable line each)
   When confirming before edits or an unconfirmed next step, close with a structured card:
     proceed with working defaults, OR walk through the un-grilled defaults one at a time (highest uncertainty first, with a "Keep this and proceed with the rest" off-ramp; okayed defaults stay Working defaults)
```

## Ground and surface what is at stake

When invoked bare mid-conversation (such as `/grill` with no extra prompt) —
especially right after proposing options, listing tangled follow-ups, or asking
a question — treat the active decision or cluster already on the table as the
subject and move straight into grounding and Question 1 instead of asking what
to grill. Only ask for a subject when the conversation has no live topic or
choice to examine.

Before asking the user anything, inspect what tools can already establish: the
codebase, its existing design paradigms (capability models, type conventions,
protocol contracts), active drafts, in-flight PRs, specs, and local state.
[Separate what you verified from what genuinely requires human judgment](../../stances/observational-grounding/SKILL.md "composition:load")
so the user spends attention on judgment rather than confirming facts you could
have read.

Two grounding checks prevent the most wasteful grills:

- **Work from settled reality and native paradigms.** If shipped code or an
  upstream PR already settles an authority boundary, or if the repo already
  uses a distinct architectural model, build from that reality rather than
  re-litigating settled choices or proposing mechanisms against the grain of
  the system.
- **Dissolve false tradeoffs before offering sliders.** When two concerns look
  opposed (such as safety vs. disk space, or strictness vs. convenience), check
  whether a cleaner mechanism gives both. Bring a tension to the user once it
  is genuinely irreducible or its resolution depends on their priorities.

When grilling an existing draft, PR, or murky problem space, open turn 1 with a
brief map of the key tensions (a few lines) before asking Question 1. Putting
your reading on the table lets the user immediately confirm you found what is
actually itching or redirect you to another seam. When the problem is already
crisp and narrow, skip the upfront map and go straight to Question 1.

## Choose the highest-leverage question

Walking a design tree or document line by line spends the user's sharpest
attention on leaves before the trunk is steady. Choose and frame each next
question for leverage:

- **Premise and contract before mechanism.** Settle whether the thing belongs,
  what boundary or contract it commits to, and what is in or out of scope
  before asking about storage layouts, runtime mechanics, or configuration.
- **One orthogonal axis per question.** Keep independent dimensions separate
  (such as ownership, interaction shape, and rollout scope). Bundling
  unrelated axes into compound options forces artificial tradeoffs between
  choices that never needed to compete.
- **Surface-leaking and hard-to-reverse choices first.** Prioritize decisions
  that leak into user understanding, public APIs, wire formats, migration
  paths, or cross-repo commitments ahead of internal plumbing that stays cheap
  to revise.
- **Sequence for legibility.** Some choices only become clear once an earlier
  answer establishes vocabulary, audience, or strategic priority. Ask the
  question that makes later choices legible first.

**Re-rank after every answer.** Let each reply
[reorganize the rest of the grill](../../stances/interpretive-synthesis/SKILL.md "composition:load"):
collapse whole branches an answer rendered moot, surface a newly exposed
tension, or recognize that what remains belongs in defaults.

## Match the posture to what is in front of you

The right kind of pressure depends on what the user hands you, and a single
grill often blends and shifts across three overlapping postures turn by turn:

- **Illuminating an unformed space.** When the user has an intuition,
  discomfort, or open problem and is still discovering what they want, asking
  what they want in the abstract leaves them doing all the framing alone. Name
  the load-bearing tension instead: two genuinely good poles pulling against
  each other (such as depth vs. readability, or explicitness vs. low friction)
  or the specific invariants that break under each path. Anchor the tension in
  a concrete user scenario, an exemplar, or what leaks into someone's
  experience. When an intuition is still forming, offer one or two small
  tentative readings they can push back against.
- **Stress-testing a concrete draft, plan, or claim.** When
  [examining a shared draft, PR, spec, or proposal together](../../stances/joint-reading/SKILL.md "composition:reference"),
  sharpen the grill. Call out smuggled assumptions, contradictions, buried
  choices that leak into user understanding, or tradeoffs the draft quietly
  dodges. Use small inline counter-sketches when a concrete contrast makes the
  reaction clear.
- **Extracting known constraints.** When the user already holds situated
  knowledge you lack — environment limits, audience, timeline, hard
  compatibility rules, or explicit priorities — state what you observed, why
  the choice changes the work, and your recommended option, then collect the
  answer briskly.

Hold file edits until the grill converges so the conversation stays lightweight
and reversible. [Keep the user's situated judgment in view](../../stances/collaborative-grounding/SKILL.md "composition:reference")
as the conversation moves: stress-testing a draft often exposes an unformed
intuition that deserves space, resolving an open tension turns the next turn
into a quick confirmation, and a simple constraint answer can reveal a hidden
contradiction in the rest of the plan.

## Match the medium to the moment

Before presenting options on a structured card, put the concrete collision in
visible prose so both you and the user are looking at the same stakes. Then
match the interaction medium to how sharp the fork actually is:

- **Structured question cards for sharp forks.** Frame each option as a
  competing user experience or concrete outcome so the user can judge directly
  without translating back from internal mechanics. Every option on a card
  competes for attention, so include only genuinely defensible choices. Put
  your recommended option first when evidence favors one; leave options
  unmarked when the choice is a pure value call between equally viable poles.
- **A single open prose question while an intuition is forming.** When
  multiple-choice options would force premature categories, drop structured
  cards and ask one focused reaction question (optionally with one or two
  tentative readings). Return to structured cards once the seam is legible.
- **Exit structured cards immediately on hesitation or pushback.** Whenever the
  user asks "why?", questions a framing, doubts an option, or says they do not
  see the tradeoff, drop structured cards for that turn and explain the
  concrete stakes in plain prose — what breaks, what leaks to users, what stays
  reversible. Let them react before putting another choice in front of them;
  re-prompting with shorter card labels wastes their attention.
- **Notice rubber-stamp drift.** When the user accepts your recommendation
  several turns in a row, especially as questions grow smaller or more
  mechanical, treat it as a signal that you may have crossed below the
  load-bearing line. Jump straight to the next genuine tension or propose
  wrapping up with defaults.

## Stop at the load-bearing boundary

Calibrate depth to what the current work commits to. An RFC, public API, or
cross-repo contract earns tighter scrutiny on surface-leaking seams; a local
spike, prototype, or exploratory pass only needs the core bet and guardrails
settled. Stop grilling once the load-bearing choices and real tensions are
resolved, and carry the remaining lower-leverage choices as grounded working
defaults.

A working default is a reversible bet you are offering to carry on the user's
behalf so they can save their attention for higher-leverage work. It earns
that trust when you have grounded it against the codebase and ecosystem and
confirmed it stays local and cheap to change later. Choices that commit public
surfaces, preserve architectural debt, or hinge on an unverified tool or idiom
belong in the grill while the user's judgment can still shape them.

Close with a concise summary that separates conviction from provisional bets,
so later turns, plans, RFCs, and sessions preserve what the user actively
committed to alongside what remains open to revision:

1. **Decisions:** load-bearing commitments the user actively authored or chose,
   each paired with the tension or reasoning that shaped it so
   [the reasoning stays attached](../../stances/relational-continuity/SKILL.md "composition:reference")
   to whatever revision, plan, RFC, or implementation follows.
2. **Working defaults:** bets held lightly — un-grilled defaults at close,
   mid-grill choices the user held provisional (*"fine for now, let's watch for
   friction"*), and defaults accepted as reasonable starting points during a
   walkthrough. Leave trivial mechanical details out, and keep each entry in
   the closing summary to a single crisp line naming the bet (and noting when
   it was already held provisional mid-grill) so the close stays easy to scan.
   Save the deeper unpacking for the walkthrough if the user wants it.

When pausing before file edits, implementation, or an unconfirmed next step,
close with a structured question card rather than asking the user to audit
bullets in freeform prose. Offer **Proceed with these working defaults**
(naming the concrete next step — revise the draft, write the plan or RFC,
implement, or leave the artifact alone) alongside **Walk through the un-grilled
defaults** (and, if one default clearly stands out, an option to walk through
just that item).

When the user chooses to walk through working defaults, step straight into
**Default 1 of N** for the un-grilled items (leaving already-discussed
provisional mid-grill accepts recorded in **Working defaults** without
re-asking them):

- **Order by uncertainty and unpack one item per turn.** Start with the working
  default carrying the most uncertainty or subtlety, and bring your grounded
  reasoning here — the bet, the assumption or tradeoff it rests on, and what
  would prompt revisiting it — so the user can think about one choice at a time.
- **Keep accepted defaults provisional and offer an early exit.** Keep options
  concrete (`Keep as working default (Recommended)`, concrete alternatives, and
  `Keep this and proceed with the rest` once more items remain). An okayed
  default remains under **Working defaults** (now better understood); it
  graduates to **Decisions** when the user redirects it, stakes a conviction on
  it, or asks to lock it in.

Where the user already asked for a non-destructive artifact — such as drafting
a plan in plan mode — carry both **Decisions** and **Working defaults**
straight into it with that distinction intact so every working bet remains
easy to revise.

When the grill reveals that the real activity is something else, route cleanly:
use [triage-loose-ends](../triage-loose-ends/SKILL.md "composition:reference")
for sorting accumulated session threads, or
[bring strategic purpose back into view](../../stances/vision-steering/SKILL.md "composition:reference")
with [steer-by-vision](../steer-by-vision/SKILL.md "composition:reference") when
competing project directions are at stake.

## Cross-harness interview surfaces

This workflow is portable across Antigravity, Codex, Claude Code, and VS Code
without coupling its judgment to any single host UI:

- **Structured question tools:** When a fork is sharp, use the host's native
  structured question tool when available (such as `ask_question`,
  `request_user_input`, or `AskUserQuestion`), falling back to numbered prose
  choices where no structured tool exists. Pair the card with visible staging
  prose in the same turn (or carry the compact stakes in the question text when
  a host suppresses surrounding prose) so the options arrive with their stakes
  attached. Leave structured cards aside whenever a turn needs an open prose
  reaction or an explanation of stakes after pushback.
- **Host built-in interview commands and modes:** Some hosts ship a generic
  interview prompt (such as Antigravity's `/grill-me`) that asks the agent to
  walk every branch of a design tree with structured multiple-choice
  recommendations. Keep the compatible discipline from those prompts —
  grounding in observable state first and asking one question at a time — while
  letting `grill` govern what stays worth asking, how each turn is framed, and
  when to stop at the load-bearing boundary. When invoked inside a constrained
  host mode such as plan mode, keep that mode's execution boundary (for
  example, drafting or revising a plan rather than editing code).
