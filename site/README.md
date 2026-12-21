# Building together reading edition

Public URL: <https://ai.wycats.dev/>

The previous address, `ai.wycats.fun`, redirects permanently to this domain,
preserving paths and query strings. The redirect is configured on the
`building-together` project in Vercel.

The site renders `instructions/building-together.instructions.md` and the
repository Markdown pages reachable through its links. Canonical Markdown owns
the wording and source relationships. The reading edition adds navigation,
illustrations, and a small set of editorial annotations.

The canonical texts are instructions written to a coding agent. The edition
says so where a reader arrives, in its own voice and apart from those texts:
small type under a small-caps label, in a page's margin or at its edges. The
reading column holds canonical prose and nothing else.

## Reading implementation

The edition is a static SvelteKit 3 + Svelte 5 + strict TypeScript workspace
package (`@wycats/reading-site`) in `site/`.

- `compiler/compile.ts` and `compiler/routes.ts` compile canonical Markdown in
  three passes: discovery builds a frozen route manifest (`/` for the essay,
  `/readings/<slug>` for reachable canonical stances and workflows, and
  `/trying` and `/style` for edition pages, while leaving agents, operational
  rules, and repository docs as validated GitHub links), rendering converts each
  route purely against that manifest, and assembly resolves questions,
  marginalia, and the index. `compiler/deployment.ts` generates
  `out/reading-site/vercel.json` with permanent 308 redirects from the earlier
  `*.html` addresses (`/index.html`, `/trying.html`, `/style.html`, and
  `/reference-1.html` through `/reference-21.html`) while keeping query strings
  intact.
- `compiler/publish.ts` copies SvelteKit's staged output (`site/build/`),
  `assets/` (excluding `assets/README.md`), and generated `vercel.json` into
  `out/reading-site/`, replacing only owned files and directories so local
  studies under `out/reading-site/type-study/` remain untouched.
- `src/lib/styles/` (`paper.css`, `typography.css`, `contents.css`,
  `marginalia.css`, `print.css`) holds the accepted Newsreader and pinned
  Fellowhand typography, `light-dark()` paper/ink tokens, paired dark artwork
  rules, `@scope (.prose)` prose isolation, `:has(dialog:modal)`, and responsive
  composition.
- `src/lib/components/` renders the reading shell, article spreads, opening
  arrival header, marginal note, Contents dialog, question guides, two-column
  index, and relationship map dialog without string HTML concatenation.
- `compiler/questions.ts` holds the editorial entrances to the collection: four
  questions from recognizable situations in the essay, each with a guide. A
  guide is authored prose explaining how someone can work through the
  situation. Each unit of it links one phrase to a note on the reading whose
  judgment contributes there; a question may also name the reading its account
  follows most closely. A reading may recur in several questions. Write and
  revise this prose following [STYLE.md](STYLE.md). The same Markdown is rendered
  at `/style`, linked from Contents and the footer as “Style of this edition.”
  It is editorial guidance, separate from the stance and workflow index.
- `compiler/guide.ts` validates each guide at build time and produces structured
  units for `QuestionGuide.svelte`. An excerpt from the essay is quoted with its
  chapter credited after an em dash; the build fails unless it occurs exactly
  once in that chapter and its linked phrase is the essay's own link to the
  note's reading. A separate cue locates the question in the essay, so excerpts
  remain optional. The build checks that cue against its source too.
  `src/lib/attachments/guides.ts` draws the strokes joining phrases to their
  notes when the margin has room; narrower, each note follows its passage behind
  a thin rule.
- `compiler/marginalia.ts` names the exact phrase, note, destination, and initial
  artwork measurements. The build fails when its phrase is absent or ambiguous in
  the intended section. The paragraph remains canonical Markdown.
- `src/lib/attachments/marginalia.ts` measures rendered phrase lines and joins
  their final underline to the initial. The note moves below the paragraph when
  the margin no longer has room. `src/lib/paper.svelte.ts`,
  `src/lib/layout.svelte.ts`, `src/lib/provenance.svelte.ts`, and
  `src/lib/contents-state.svelte.ts` manage paper, deferred artwork, native
  dialogs, SvelteKit `snapshot()` history restoration (leaving reloads closed),
  current section tracking, and focus on return. `src/lib/origin.ts` owns what an
  address establishes about the reader's path (story origin, note, chosen
  question), the manifest-checked links that carry it, the return it leads to,
  and which question unfolds at a passage.
- `compiler/edition.ts` holds what the edition says about itself: the note beside
  the essay's opening, the colophon in Contents, the sentence a direct arrival
  reads at the head of a reading, the foot of each page, and the description and
  clean canonical URL a shared link shows. `compiler/illustrations.ts` places the
  note in the opening spread as an `aside`, outside every canonical paragraph.
  Its doors (`data-open-contents`) open Contents at the questions or the index;
  they need JavaScript and stay hidden without it.
- `TRYING.md` is rendered at `/trying`, “Trying the plugin”. It explains
  what installing gives an agent, how each application supplies ongoing
  guidance, and a first investigation. The repository's
  setup guide owns the commands: the page links to its sections, and the
  build fails if a linked section is missing or a quotation is not the credited
  document's exact words. Links to readings the essay already reaches stay in
  the book. Like `/style`, it is an edition page with a fixed address and
  is left out of the index.
- `assets/` contains the accepted paired artwork and local fonts, including
  Newsreader's license. See `assets/README.md` for their provenance.

The representative route is **Working through a change → Contents → “The change
worked as predicted. What did it teach us?” → Hypothesis Evaluating → Interpretive
Synthesis → return to the passage**. The marginal note offers the same excursion
with its focused relationship map.

Contents is one leaf in three parts. **Chapters** keeps the story's order beside
a short colophon: the essay's own description in italics, a sentence naming
what the edition is and whom its texts address, and the way to “Trying the
plugin”. **Questions to begin from** opens with a sentence on what a question
unfolds to. Folded, each question shows its `situation`: one or two plain
sentences on the circumstances it begins from, so a reader can recognize them
before opening it. Unfolded, the lead takes over. Each question's guide
explains how to work through its situation, quotes the passage where it arises,
and notes what each of its readings contributes there. A reading that recurs
names its other questions (“Also in…”), so a second appearance reads as the
same reading in another encounter. The
**Index of readings** is an annotated table: stances and workflows flow in two
independent columns, each opened by a Fellowhand title and a sentence on what
its readings are. Each entry starts on its own line with the reading's name on
the left edge. The right edge of that line holds red chapter numerals, the form
the chapter list uses, each resuming the first passage in that chapter citing
the reading. A one-line gloss hangs beneath the name; readings the text never
cites add a *see* line naming the readings that do. The index is generated, so
a new resource is findable without editorial work, and it is the no-script
fallback at the foot of every page.

Opening Contents on the story captures the paragraph crossing the reading line
below the fixed tools, or the next paragraph if that line is in a gap. It uses
the last paragraph when the reader is beyond the prose. Each opening captures
the location anew and unfolds the question whose passage the reader has reached
in that chapter. Reference links carry the origin through questions, the index,
and related readings; local section links retain their normal navigation.

When a reader follows a link out of Contents, the browser history entry keeps
the open question, scroll position, focused link, and captured passage. Back
restores that view and its passage links, including when the browser rebuilds
the document. Closing Contents explicitly or reloading the page leaves it
closed.

A reference page follows one principle: the argument occupies the column,
orientation keeps to its edges, and relationships annotate the material they
illuminate. Its head and foot edges hold the way back into the book in one
voice. With no known origin they name the book (“Building together, the essay
this reading accompanies”) and claim no return. At the head of a canonical
reading, that arrival also reads “Both are written to a coding agent” and the
sentence the index gives its kind, since nothing else on the page says whom
“you” addresses or what a stance is. When the address names a story
passage (`from`), both edges and Contents read “Return to the passage”, followed
by the chapter numeral and the passage's opening words; with `note`, they read
“Return to the note” and reopen it. The reading arrives first: its Fellowhand
title, with its kind as a small-caps label on the title line, and its opening
paragraph. The questions it belongs to annotate that opening (in the margin at
wide widths, after it otherwise), each in the words Contents gives it, with an
“Open this question” control. This describes membership, not the reader's path.

A reading chosen from a question carries that question (`question`) as well.
Origin and question are carried through further reference links, unless a link
names its own question, so a later return still reaches the original passage.
On arrival, the annotation for the chosen question offers “Back to this
question”; on a later reading outside that question, a “From the question” note
names it. Contents then opens at that question. Origin, question, and the
return they lead to are computed in `src/lib/origin.ts` and covered by tests.

Returning from a prose link, Contents, or an index locator brings the passage,
and the chapter heading it opens, into view; returning to a note lands on its
passage too. A reading mark and rule in the margin identify the passage and
serve as its focus indicator until focus moves on.
Every page's foot offers the questions and the index again, for a reader who
has finished and is deciding where to go, and links to “Trying the plugin”, the
repository's installation instructions and source, and the style guide. The
essay's foot also repeats the colophon's sentence on what the edition is. None
of this changes the authored story.

The fixed Contents and paper controls stand on a band of paper that fades at
its lower edge, so prose scrolling beneath them never shows between or behind
them. Below about 1430px the reading column passes under those controls.
The prose and reference links remain available without JavaScript, with the note
in flow and the annotated index at the end of the page.

The current manuscript face covers lowercase letters and B, O, S, W. Most
manuscript headings use lowercase while Building together keeps its authored B.
Quieter capitals and additional glyph coverage remain later font work.

Lowercase letters and spaces use the pinned 7 November 2026 integrated Fellowhand
review baseline (`assets/fonts/fellowhand-reading-2026-11-07-integrated.woff2`).
B, O, S and W continue to use the 2 November t-release snapshot: the new export
does not include capitals. Both snapshots use the same units per em and vertical
metrics.

The new snapshot combines optical placement, coordinated tall heads and the
separated-arm fyg construction. Fellowhand remains in development; crowded
`ef/et/en` encounters and wide `f`–ascender encounters remain under review.
This asset is a fixed copy, so later font experiments do not change the edition.

Source: Fellowhand's `out/reading-site/spacing-audit/fellowhand-baseline/fonts/fellowhand-baseline.woff2`,
from the integrated baseline reviewed on 7 November 2026.
SHA-256: `ece8adb80437eb1c567bf026c9ca1818b8c74000fb0b1a1e68fa9be75713cd48`.

## Build and check

```sh
pnpm install --frozen-lockfile
pnpm build:site
pnpm check:site
pnpm test:site
```

The generated site is in `out/reading-site/`. It contains prerendered static
HTML, local assets, SvelteKit client chunks (`_app/`), and the generated Vercel
configuration. Source paths, conversation records, study screenshots,
`assets/README.md`, and the local reading copy's `sources.json` are excluded.

For a local preview of the built site with the generated `vercel.json` redirects
and rewrites active:

```sh
pnpm build:site
pnpm preview:site
```

The preview server serves `out/reading-site/` at `/` (default
<http://127.0.0.1:4179/>). Publishing replaces only owned files and directories
in `out/reading-site/`; local studies under `out/reading-site/type-study/` remain
separate. `WORK-STACK.md` records the accepted design and deferred cases.

Tests run across two layers (`pnpm test:site:unit` and `pnpm test:site:e2e`):
- **Vitest Node (`tests/compiler/` and `tests/parity/`)** verifies that all story
  paragraphs survive rendering, annotation phrases have an unambiguous match,
  “Trying the plugin” quotes the setup guide exactly and links to sections that
  exist, every page's index lists each reading once, each question's cue and
  readings resolve, provenance carries cleanly across hops, `publish.ts`
  preserves `type-study/`, and emitted HTML matches the frozen editorial baseline.
- **Playwright Chromium (`tests/e2e/`)** runs against the built
  `out/reading-site/` served through `vercel.json` rules. It verifies all 24
  legacy 308 redirects, no-JS reading, zero console/hydration errors, the full
  reader journey, Back/Forward restoration vs. closed reload, theme switching and
  storage-blocked fallbacks, deferred artwork, responsive note focus transitions,
  both map views, deterministic SVG marginalia/guide geometry, toolbar clearance,
  zero horizontal overflow across viewports and enlarged text, and
  `@axe-core/playwright` accessibility across light and dark paper.

## Deployment

The validation workflow builds, typechecks (`svelte-check` and `tsc`), link-checks,
and unit/parity-tests the site on Linux and Windows for pull requests and pushes
to `main`. On Linux, it also runs the full Playwright Chromium E2E, geometry, and
accessibility suite against the built `out/reading-site/` artifact. External
links are not fetched during CI.

After the full validation matrix passes on `main`, the deployment job publishes
the validated Linux artifact to Vercel. The project is `building-together` in
`yehuda-katzs-projects`; it has no separate Git-triggered deployment. Changes to
generated plugin output alone do not trigger the workflow.

Deployment credentials live in the GitHub environment `reading-site-production`,
restricted to `main`. Its `READING_SITE_VERCEL_TOKEN` secret is scoped to this
Vercel project. Pull request validation does not use the environment or token.
The token expires October 18, 2027. Before then, create a replacement with the
same project scope and update that environment secret. The deployment supplies
`VERCEL_PROJECT_ID` and `VERCEL_ORG_ID` directly: the CLI's `--scope` lookup needs
account access unavailable to a project-scoped token.

To publish a reviewed build manually:

```sh
pnpm build:site
pnpm check:site
VERCEL_PROJECT_ID=prj_SMTCNO0JzmmzaOM4TXjwy3BiqLa5 VERCEL_ORG_ID=team_1A5hxCsAnX5KFLm69oklRZWB vercel deploy out/reading-site --prod --yes
```

Upload only the generated directory so local working records remain outside
the deployment. The original `building-together-ruby.vercel.app` URL remains
available alongside the custom domain.
