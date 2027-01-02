---
name: technical-diagrams
description: Use when creating, revising, or reviewing a technical diagram for
  an RFC, spec, or design document, or when replacing a Mermaid block with a
  checked-in figure. Compose a static Warm-Paper SVG whose geometry carries the
  argument, then verify it as an external image in light, dark, and narrow
  renders.
metadata:
  wycats.kind: workflow
  wycats.user-invocable: "true"
  wycats.invocation: contextual
---

# Technical Diagrams

A technical diagram is an argument drawn as geometry: the shape of the figure
should be the shape of the relationship it explains. The work has three phases.
**Compose** decides what the figure argues and what silhouette makes that
argument visible; it is the core, and most weak diagrams fail there. **Draw**
writes a standalone SVG under a fixed contract so the file renders the same
wherever it is embedded. **Verify** looks at the finished file the way a reader
will meet it, as an external `<img>`, and sends you back to whichever phase the
render contradicts.

```text
repeat:
  1. Compose: name the argument, choose the silhouette, assign ink to meaning
  2. Draw: write the standalone SVG under the contract
  3. Verify: render as <img> in light 680px, dark, and 360px
  4. Clipped or colliding geometry, weak contrast → return to 2
  5. The argument is not readable at reading size → return to 1
  6. All three renders read cleanly → embed and finish
```

[reference.md](reference.md) holds the lookup material each phase points to:
the token table, layout archetypes, the SVG skeleton, and the verification
script. Open it when you reach the step that needs it.

## Choose the medium

Documents that people rely on, such as RFCs and specs, carry **static
standalone SVGs** checked in beside them. The file has no `<script>`, no
external URLs, fonts, or images, and no `<foreignObject>`, so it renders under
`img-src 'none'; script-src 'none'; style-src 'unsafe-inline'` and in any
Markdown host.

Hand-author the SVG by default. A hand-written figure of about a hundred lines
is a legible source document, and its coordinates are editorial decisions. When
dense, repetitive geometry would make hand edits error-prone, check in a
deterministic Node 24+ `.ts` generator beside its `.svg` and confirm that
regenerating leaves no diff; [the generator contract](reference.md#generated-figures)
gives the details. Interactive HTML figures belong to standalone exploratory
notes. An RFC can link to one, and its own figure stays static.

## Phase 1: Compose the argument

Start from the sentence the figure should let a reader say afterward, such as
"every caller passes through one narrow contract" or "crossing back from reaped
to active takes an explicit cold start."
[Work from what the reader knows at the point where the figure appears](../../stances/reader-orientation/SKILL.md "composition:load"):
the surrounding prose has introduced some terms and not others, and the figure
will be read at column width without zooming.

Then choose a silhouette that makes the sentence literal. A contract that
narrows should look narrow; a one-way boundary should be a wall that paths
cross once; state that survives a handoff should be a line that stays unbroken
beneath it. The [layout archetypes](reference.md#layout-archetypes) collect
compositions that have worked. Treat them as strategies to adapt, since the
subject decides the coordinates, and watch out for **exemplar gravity**: a
converging conduit (narrow waist / hourglass) is earned only when every lane
actually passes through that narrow contract and its narrowness is the main
claim. If a major lane stays local or bypasses the neck, drawing an hourglass
contradicts the prose — pick a silhouette that fits the real geometry while
keeping the Warm-Paper grammar constant.

Three judgments shape the composition.

**Plates or prose.** Draw an enclosing shape only for something a reader could
point at: a durable object, a scope, or a trust or process boundary. Titles,
explanations, and lists are prose, and alignment, whitespace, and hairline
rules organize them without a border. A box drawn only to hold text claims a
containment the system does not have, and a page of such boxes hides the one
boundary that matters.

**Ink carries meaning.** Teal marks the primary flow or authority. Rust
(`--warn`) marks the exception, caution, or boundary crossing. Plum is
available when a third role is real. Say each distinction in words or geometry
as well, so it survives grayscale. Color assigned by column position teaches
the reader a code that means nothing.

**What stays out.** A figure that draws every message buries the point. Facts
left out of the geometry need a home in the surrounding prose, using `<desc>`
only as a supplement for standalone SVG viewing (Markdown `<img>` embeds expose
the alt text, not `<desc>`). If the argument will not fit at 680 units,
simplify it or split it into two figures; shrinking the type only moves the
failure to the reader.

## Phase 2: Draw under the contract

Begin from [the skeleton](reference.md#svg-skeleton). An SVG shown through
`<img>` is its own document: it inherits no page color, font, or CSS variable.
Each requirement below closes a failure observed in real figures.

- **Intrinsic size.** Set `width`, `height`, and `viewBox` to matching values.
  The default reading width is `680`; height follows the composition. A root
  with only a `viewBox` has no intrinsic size and can collapse to a blank
  sliver when embedded or captured.
- **Own canvas.** Paint
  `<rect width="100%" height="100%" fill="var(--paper)"/>` first and keep a
  16–24px margin inside it, so the figure sits on opaque paper on any page.
- **Own theme.** Declare the [semantic tokens](reference.md#semantic-tokens) in
  an inline `<style>` with an `@media (prefers-color-scheme: dark)` override.
  Bare `currentColor` with opacity is forbidden unless the SVG sets its own
  `color` from a token: an external image does not inherit the page's text
  color, so such a figure turns into dark ink on a dark page.
- **Contrast by role.** Text reaches 4.5:1 and essential graphics reach 3:1
  against their ground. `--hair` sits near 1.25:1 and is for decorative
  dividers and guides only. Arrows, boundaries, and data lines use an ink or
  accent token.
- **Type by role.** Serif (`Newsreader`, Georgia) for conceptual headings and
  titles, sans (`system-ui`) for explanatory labels, and monospace
  (`ui-monospace`, `Geist Mono`) for identifiers, kickers, and wire tokens.
  Fonts resolve from the viewer's machine, so leave room for fallback metrics.
- **Arrow clearance and wire labels.** When arrows connect unboxed text rows,
  do not terminate every arrow at one arbitrary column x-coordinate — that
  creates an "invisible bounding box" where wide labels nearly touch an arrow
  while short labels float far away. Measure real rendered text and plate
  extents (via `getBBox()` in the browser pass) so horizontal arrows keep a
  uniform visual gap (about 12–14 units) from the actual rendered edge on both
  ends. Place frame and message labels cleanly above or below the arrow shaft
  rather than setting bordered pill badges on top of wires.
- **Accessible name.** Put `role="img"`, `aria-labelledby="title"`, and
  `aria-describedby="desc"` on the root, with `<title id="title">` and
  `<desc id="desc">` as its first children. The description states the
  relationship the figure shows, including what the geometry left out.

Copy every identifier, state name, and transition label from the source
document character for character. A figure that paraphrases a wire token
creates a second, unsearchable vocabulary.

Embed with a Markdown image whose alt text works alone:

```text
![concise accessible alt](assets/slug.svg "Optional visible caption")
```

Through `<img>`, assistive technology receives the alt text and not the SVG's
internal title, so the alt states the figure's conclusion concisely. The quoted
string becomes a caption where the host renders one and a tooltip elsewhere;
nothing essential should live only there.

## Phase 3: Verify as an external image

This gate is mandatory for every new or changed figure. Render the finished
file **embedded through `<img src="...">`** in a headless browser, in three
conditions:

1. light mode at about 680px,
2. dark mode (`prefers-color-scheme: dark`),
3. a narrow 360px viewport.

In each, confirm that the image decodes to nonblank pixels at its declared
dimensions, that type is legible at the rendered size, that contrast holds,
and that no text is clipped and no arrow runs through a label. The
[verification script](reference.md#verification-script) produces the captures
and the mechanical findings; the judgment about legibility comes from opening
the captures and tracing each path from origin to destination.

[Establish what each capture actually shows before relying on it](../../stances/observational-grounding/SKILL.md "composition:reference").
A screenshot file proves only that a capture ran: in the corpus behind this
guide, three captures of size-less SVGs were blank 48×66 images that passed for
evidence until someone opened them. Inline SVG and a direct file view both
inherit or hide conditions that `<img>` embedding does not, so they cannot
stand in for this check. When the host brokers browser access, run the same
three conditions through it. If a condition cannot be rendered, report that
condition as unverified.

A finding returns to the phase that owns it. Collisions, clipping, and contrast
go back to drawing. A figure that is intact and still hard to read at 360px
usually carries too much, which is a composition question.

## Retiring a Mermaid block

A Mermaid block is an inventory of facts laid out by a generic algorithm. The
conversion keeps the facts and replaces the layout with an argument.

1. Find the blocks (`rg -n '^\s*```mermaid'`) and read each with the prose
   around it.
2. List what the block asserts: participants or states, transitions, guards,
   and exact identifiers. Check each against the document's prose, which is
   the authority when the two differ.
3. Name the argument the ladder or state graph buries, then run Phase 1. The
   [Mermaid mapping](reference.md#from-mermaid-to-a-composition) suggests where
   sequence and state diagrams usually land.
4. Account for every listed fact: drawn in the figure or carried by surrounding
   prose (using `<desc>` only as a supplement, since Markdown `<img>` embeds do
   not expose it). Add prose for any fact that would otherwise disappear, and
   tell the author which edges the figure no longer draws.
5. Draw and verify through Phases 2 and 3, saving the file under the
   repository's existing asset naming, such as `assets/0008-<slug>.svg`.
6. Replace the fence with the Markdown image in the same change, repair prose
   that refers to "the sequence diagram below," and rerun the search and the
   repository's document checks.

When the figure sits in an RFC, the
[RFC writing workflow](../rfc-writing/SKILL.md "composition:reference") governs
the prose around it.

## Hand back

Report the SVG path, the Markdown line that embeds it, the three captures, and
anything unverified. When a composition choice dropped or merged facts from the
source, name them so the author can judge the trade.
