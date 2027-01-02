# Technical Diagrams Reference

Lookup material for the [Technical Diagrams](SKILL.md) workflow. Each section
serves one step of that workflow and assumes you have read its phase.

- [Semantic tokens](#semantic-tokens)
- [Type and stroke scale](#type-and-stroke-scale)
- [SVG skeleton](#svg-skeleton)
- [Layout archetypes](#layout-archetypes)
- [From Mermaid to a composition](#from-mermaid-to-a-composition)
- [Static contract check](#static-contract-check)
- [Verification script](#verification-script)
- [Generated figures](#generated-figures)

## Semantic tokens

The roles are shared across repositories; the Warm-Paper values are the
default. Contrast is measured against `--paper` (light / dark) and stays within
0.7 of these figures on `--surface`.

| Token       | Light     | Dark      | Role                                               | Contrast      |
| ----------- | --------- | --------- | -------------------------------------------------- | ------------- |
| `--paper`   | `#f8f6f1` | `#161513` | Opaque canvas                                      | —             |
| `--surface` | `#f2efe8` | `#1d1b18` | Band or plate fill                                 | 1.06 / 1.06   |
| `--ink`     | `#1e1c1a` | `#ece7de` | Headings, primary text, neutral essential strokes  | 15.7 / 14.8   |
| `--ink2`    | `#57524c` | `#ada69b` | Explanatory text                                   | 7.2 / 7.6     |
| `--ink3`    | `#6e675f` | `#958e83` | Kickers, edge labels, quiet essential strokes      | 5.2 / 5.6     |
| `--hair`    | `#e2ddd3` | `#2d2a25` | Decorative dividers and guides only                | 1.25 / 1.28   |
| `--teal`    | `#1b6460` | `#62b8b2` | Primary flow, authority                            | 6.4 / 7.8     |
| `--warn`    | `#9a3412` | `#e07a3f` | Exception, caution, boundary crossing              | 6.8 / 6.1     |
| `--plum`    | `#6e1d4b` | `#d982b0` | Optional third role, when two accents cannot say it | 10.0 / 6.8    |

Two consequences follow from the numbers:

- `--hair` never carries an arrow, a boundary, or a data line. A reader who
  loses every hairline should lose nothing they need.
- A `--surface` fill is nearly invisible against `--paper` by design. When the
  edge of a plate is itself the boundary being argued, stroke it with `--ink3`
  or an accent so the boundary reaches 3:1.

A repository may override hues when its subject warrants it, for example
syntax colors in a code-transformation figure. Keep the role names, supply
both light and dark values, recompute contrast against both grounds, and
record the override where that repository documents its figures.

## Type and stroke scale

Sizes are in user units at a 680-unit width, where one unit is one CSS pixel at
full reading width. At 360px the figure renders at roughly half scale, which is
why the small end of each range needs the narrow capture.

| Role                 | Face  | Size      | Token             |
| -------------------- | ----- | --------- | ----------------- |
| Conceptual heading   | serif | 15–18, 600 | `--ink`          |
| Singular focal title | serif | 22–28     | `--ink`           |
| Explanatory label    | sans  | 12–14     | `--ink2`          |
| Identifier, wire token | mono | 10.5–12  | `--ink` or the owning accent |
| Kicker               | mono, uppercase, tracked 1.2 | 9.5–10.5, 600 | `--ink3` or an accent |

Parallel branches use the same face and weight for parallel elements; a serif
heading on one track and a mono line on the other makes one look heavier than
the argument intends.

| Stroke                         | Width   |
| ------------------------------ | ------- |
| Decorative hairline            | 1       |
| Secondary edge, return wire    | 1.4–1.8 |
| Primary fork or bus            | 2.5, round caps |
| Physical conduit               | 5.5–9   |

Curves are cubic Béziers whose end tangents are horizontal or vertical, so a
path leaves and arrives square to what it connects. Arrowheads are explicit
filled triangles 8–10 units long, aligned to the path's centerline. Solid means
live or current; dashed (`4 3`) means deferred, blinded, or explicit, and a
figure that uses both says so in a label. Leave at least 56 units of gutter
wherever an arrow carries a label. When arrows connect unboxed text rows or
plates, terminate each shaft at a uniform 12–14 unit gap from that row's actual
rendered `getBBox()` edge rather than a fixed invisible column line, and place
wire labels cleanly above or below the shaft rather than in pill badges sitting
on top of the line.

## SVG skeleton

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 240" width="680" height="240"
     role="img" aria-labelledby="title" aria-describedby="desc">
  <title id="title">A concise name for the relationship</title>
  <desc id="desc">What the figure shows: where paths start, what they cross, where they end, and any fact the geometry leaves to prose.</desc>
  <style>
    :root {
      --paper: #f8f6f1;
      --surface: #f2efe8;
      --ink: #1e1c1a;
      --ink2: #57524c;
      --ink3: #6e675f;
      --hair: #e2ddd3;
      --teal: #1b6460;
      --warn: #9a3412;
      --serif: "Newsreader", "Iowan Old Style", Georgia, serif;
      --sans: system-ui, -apple-system, "Segoe UI", sans-serif;
      --mono: ui-monospace, "Geist Mono", "SFMono-Regular", Menlo, Consolas, monospace;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --paper: #161513;
        --surface: #1d1b18;
        --ink: #ece7de;
        --ink2: #ada69b;
        --ink3: #958e83;
        --hair: #2d2a25;
        --teal: #62b8b2;
        --warn: #e07a3f;
      }
    }
    text { font: 12.5px var(--sans); fill: var(--ink2); }
    .heading { font: 600 16px var(--serif); fill: var(--ink); }
    .code { font: 11px var(--mono); }
    .kicker { font: 600 10px var(--mono); letter-spacing: 1.2px; fill: var(--ink3); }
    .ink { fill: var(--ink); }
    .teal { fill: var(--teal); }
    .warn { fill: var(--warn); }
    .rule { fill: none; stroke: var(--hair); }
    .flow { fill: none; stroke-width: 2.5; stroke-linecap: round; }
  </style>
  <rect width="100%" height="100%" fill="var(--paper)"/>

  <!-- 20-unit margin: content lives in x 20..660, y 20..220 -->
  <text class="kicker" x="20" y="32">KICKER NAMING THE DISTINCTION</text>
  <path class="rule" d="M20 44.5H660"/>

  <text class="heading" x="20" y="124">Shared starting state</text>
  <text x="20" y="143">Held in <tspan class="code ink">exact_identifier</tspan></text>

  <!-- One origin, two outcomes; tangents are horizontal at both ends -->
  <path class="flow" stroke="var(--teal)" d="M190 120 C224 120 224 84 254 84"/>
  <path class="flow" stroke="var(--warn)" d="M190 120 C224 120 224 172 254 172"/>
  <path class="teal" d="M252 79 L262 84 252 89 Z"/>
  <path class="warn" d="M252 167 L262 172 252 177 Z"/>

  <text class="kicker teal" x="274" y="70">PRIMARY PATH</text>
  <text class="heading" x="274" y="90">Ordinary outcome</text>
  <text class="kicker warn" x="274" y="158">EXCEPTION</text>
  <text class="heading" x="274" y="178">Held for a decision</text>
</svg>
```

Add `--plum` to both token blocks only when the figure uses it. SVG text does
not wrap: break lines with separate `<text>` elements or positioned `<tspan>`s,
and set `text-anchor` deliberately. Local fragment references such as
`url(#id)` are fine; nothing else may be referenced.

## Layout archetypes

Each archetype names an argument and the geometry that makes it literal. The
exemplar paths are on Yehuda's machine under `~/Code`; the descriptions stand
alone when those files are unavailable.

| Archetype | Argues | Geometry |
| --------- | ------ | -------- |
| **Converging conduit (narrow waist)** | Many callers, one narrow contract, interchangeable implementations ($M \times N \to M + N$) | Thick lanes merge into a visibly narrow neck, then fan out onto one `--surface` strip. No boxes around callers. **Eligibility test:** does every lane entering from below actually cross the narrow contract, and is that narrowness the main claim? If a lane stays local or bypasses the neck, choose another archetype instead of forcing an hourglass. Exemplar: `glade-board/docs/rfcs/assets/0003-board-layers.svg`. |
| **Two-track fork** | One starting state, two outcomes that differ in kind | A shared entry on the left, symmetric teal and rust curves, aligned tracks separated by one hairline. Exemplar: `glade-board/docs/rfcs/assets/0007-read-to-settle.svg`. |
| **Trust strata** | Who can see or do what while an exchange crosses a boundary | Two or three horizontal bands, one per party, with time running left to right. The party that sees nothing gets a visibly broken or dashed stretch; state that survives is an unbroken line in its band. Replaces most sequence ladders. |
| **Loop with a one-way gate** | A lifecycle with a cheap cycle and an irreversible exit | A closed loop for the recurring states, a vertical wall that paths cross once, and a distinct dashed arc for any explicit way back. Replaces most state graphs. |
| **Pipeline with lineage strip** | Operations in order, and the durable artifacts they leave | Borderless stage columns along the top; beneath them a quieter `--surface` strip carrying the chain of artifacts. |
| **Typographic columns** | Responsibilities divided among a few parties | Aligned text columns with kickers and hairline separators; one accent path marks the second mode of operation. Exemplar: `typebook/docs/media/architecture.svg` (for structure; its root lacks `width`/`height` and a dark theme). |

A **consequence strip** can sit under any of these: a hairline-ruled footer
that answers a second question, such as "what does each party hold?", without
loading the main geometry.

Compositions to recognize and replace:

- Cards nested in cards, where typography and one band would do.
- Accent colors assigned per column.
- Tall request/response ladders and state graphs with a dozen crossing edges.
- Arrows terminating at a fixed invisible column edge instead of a uniform
  12–14 unit gap from each row's actual rendered text or plate bounds, or pill
  badges pasted directly on top of wire shafts.
- Unearned hourglass conduits where a major lane actually bypasses the neck.
- `currentColor` strokes with `rgba()` fills on a transparent canvas, as in
  `glade-board/docs/rfcs/assets/0005-worktree-checkpoints.svg`, which dims to
  low-contrast borders and arrows in dark mode.

## From Mermaid to a composition

| Mermaid source | What it usually buries | Likely archetype |
| -------------- | ---------------------- | ---------------- |
| `sequenceDiagram` with a `par`, `Note over`, or long-poll | Which party is blind or frozen, and what stays alive across the gap | Trust strata |
| `sequenceDiagram` that is a straight relay | An ordered pipeline and its artifacts | Pipeline with lineage strip |
| `stateDiagram-v2` with a cycle and terminal states | The warm cycle, the point of no return, the explicit way back | Loop with a one-way gate |
| `stateDiagram-v2` or `flowchart` that branches once | Two outcomes that differ in kind | Two-track fork |
| `flowchart` of components | Ownership and the one contract between them | Converging conduit or typographic columns |

Mermaid gives every edge equal weight. Group the edges by what they establish:
edges that make up the argument are drawn, edges that detail one step collapse
into a label or stay in the prose walkthrough, and several states that share a
fate can become one rail with a label each. Timeouts, TTLs, and guard
conditions are usually the most precise facts in the block; keep them verbatim
as mono labels.

## Static contract check

Run before rendering; these are properties a render cannot show.

```bash
svg=docs/rfcs/assets/0000-slug.svg
xmllint --noout "$svg"
# Root carries matching intrinsic size and the accessibility attributes (XML-aware, attribute-order and newline safe).
test "$(xmllint --xpath 'concat("0 0 ", /*/@width, " ", /*/@height)' "$svg")" \
  = "$(xmllint --xpath 'string(/*/@viewBox)' "$svg")"
test "$(xmllint --xpath 'string(/*/@role)' "$svg")" = "img"
test "$(xmllint --xpath 'string(/*/@aria-labelledby)' "$svg")" = "title"
test "$(xmllint --xpath 'string(/*/@aria-describedby)' "$svg")" = "desc"
test "$(xmllint --xpath 'count(//*[local-name()="title" and @id="title"])' "$svg")" = "1"
test "$(xmllint --xpath 'count(//*[local-name()="desc" and @id="desc"])' "$svg")" = "1"
grep -c 'prefers-color-scheme: dark' "$svg"
grep -c '<rect width="100%" height="100%" fill="var(--paper)"/>' "$svg"
# Expect 0: no external href / xlink:href targets (quote- and whitespace-safe).
test "$(xmllint --xpath 'count(//@*[local-name()="href" and not(starts-with(normalize-space(.), "#"))])' "$svg")" = "0"
# Expect no output: scripts, embedded documents, external CSS/url references, event handlers.
grep -nEi '<script|<foreignObject|<image|<iframe|@import|@font-face|url\([^#]|[[:space:]]on[a-z]+[[:space:]]*=' "$svg"
# Expect no output unless the SVG sets its own `color` from a token.
grep -n 'currentColor' "$svg"
```

Each `test` command should exit `0` and each `grep -c` should print `1`.

## Verification script

The script embeds the SVG through `<img>` on a page whose background differs
from the paper, so a transparent canvas is visible as a failure. It serves the
file from an intercepted origin with the static-asset CSP, captures four
renders, and reports mechanical findings. It needs the `playwright` package and
a Chromium it can launch; where browser access is brokered by the host,
reproduce the same conditions through the broker and apply the same checks by
eye and by evaluating the same expressions.

```js
// verify-diagram.mjs — usage: node verify-diagram.mjs path/to/figure.svg [out-dir]
import { mkdir, readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { chromium } from "playwright";

const svgPath = resolve(process.argv[2]);
const outDir = resolve(process.argv[3] ?? ".diagram-verify");
const slug = basename(svgPath, ".svg");
const svg = await readFile(svgPath, "utf8");
const rootTag = /<svg\b[^>]*>/.exec(svg)?.[0] ?? "";
const wMatch = /\bwidth="([\d.]+)"/.exec(rootTag);
const hMatch = /\bheight="([\d.]+)"/.exec(rootTag);
if (!wMatch || !hMatch) throw new Error("root <svg> needs numeric width and height");
const [width, height] = [Number(wMatch[1]), Number(hMatch[1])];

const ORIGIN = "http://diagram.test";
const CSP = "default-src 'none'; img-src 'none'; script-src 'none'; style-src 'unsafe-inline'";
const harness = `<!doctype html><meta name="color-scheme" content="light dark">
<style>
  body { margin: 0; background: Canvas; }
  main { max-width: 680px; margin: 0 auto; padding: 16px; }
  img { display: block; max-width: 100%; height: auto; }
</style>
<main><img src="/figure.svg" alt=""></main>`;

const failures = [];
const fail = (where, message) => failures.push(`${where}: ${message}`);

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();

async function open(name, options) {
  const context = await browser.newContext(options);
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) {
      fail(name, `unexpected request ${url.href}`);
      return route.abort();
    }
    return url.pathname === "/figure.svg"
      ? route.fulfill({
          contentType: "image/svg+xml",
          headers: { "content-security-policy": CSP },
          body: svg,
        })
      : route.fulfill({ contentType: "text/html", body: harness });
  });
  const page = await context.newPage();
  page.on("console", (message) => {
    if (message.type() === "error") fail(name, `console: ${message.text()}`);
  });
  return { context, page };
}

const corners = {};
// Pass 1: the reader's view. External <img>, light and dark, 680px and 360px.
for (const colorScheme of ["light", "dark"]) {
  for (const viewport of [712, 360]) {
    const name = `${slug}-${colorScheme}-${viewport === 712 ? 680 : 360}`;
    const { context, page } = await open(name, {
      colorScheme,
      deviceScaleFactor: 2,
      viewport: { width: viewport, height: Math.max(height + 64, 300) },
    });
    await page.goto(`${ORIGIN}/`);
    const seen = await page.evaluate(async () => {
      const img = document.querySelector("img");
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const context2d = canvas.getContext("2d");
      context2d.drawImage(img, 0, 0);
      const { data } = context2d.getImageData(0, 0, canvas.width, canvas.height);
      const colors = new Set();
      for (let i = 0; i < data.length; i += 4 * 97) {
        colors.add(`${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`);
      }
      const box = img.getBoundingClientRect();
      return {
        natural: [img.naturalWidth, img.naturalHeight],
        shown: [box.width, box.height],
        corner: [...data.slice(0, 4)],
        colors: colors.size,
      };
    });
    if (seen.natural[0] !== width || seen.natural[1] !== height) {
      fail(name, `decoded ${seen.natural.join("×")}, declared ${width}×${height}`);
    }
    if (seen.shown[0] > viewport || seen.shown[1] === 0) {
      fail(name, `rendered ${seen.shown.join("×")} in a ${viewport}px viewport`);
    }
    if (seen.corner[3] !== 255) fail(name, "canvas corner is not opaque paper");
    if (seen.colors < 2) fail(name, `only ${seen.colors} distinct color; render looks blank`);
    corners[colorScheme] ??= seen.corner.join(",");
    await page.locator("main").screenshot({ path: join(outDir, `${name}.png`) });
    console.log(`${name}: decoded ${seen.natural.join("×")}, shown ${seen.shown.map(Math.round).join("×")}, corner rgba(${seen.corner.join(",")})`);
    await context.close();
  }
}
if (corners.light && corners.dark && corners.light === corners.dark) {
  fail(slug, `light and dark paper corners are identical (${corners.light}); dark theme did not apply`);
}

// Pass 2: geometry. Open the SVG as a document at 1 unit = 1px and measure text & arrow gaps.
{
  const name = `${slug}-geometry`;
  const { context, page } = await open(name, { viewport: { width, height } });
  await page.goto(`${ORIGIN}/figure.svg`);
  const { findings, clearances } = await page.evaluate(() => {
    const svgNS = "http://www.w3.org/2000/svg";
    const { width: w, height: h } = document.documentElement.viewBox.baseVal;
    const xform = (pt, m) => (m ? new DOMPoint(pt.x, pt.y).matrixTransform(m) : pt);
    const rootBox = (node, m = node.getCTM()) => {
      const b = node.getBBox();
      const pts = [
        xform({ x: b.x, y: b.y }, m), xform({ x: b.x + b.width, y: b.y }, m),
        xform({ x: b.x, y: b.y + b.height }, m), xform({ x: b.x + b.width, y: b.y + b.height }, m),
      ];
      const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
      const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
      return { left, top, right, bottom, width: right - left, height: bottom - top };
    };
    const boxGap = (a, b) => {
      const dx = Math.max(a.left - b.right, b.left - a.right, 0);
      const dy = Math.max(a.top - b.bottom, b.top - a.bottom, 0);
      if (dx === 0 && dy === 0) return -1;
      return Math.hypot(dx, dy);
    };
    const markerOverhang = (node, attr) => {
      const ref = node.getAttribute(attr) || getComputedStyle(node)[attr === "marker-end" ? "markerEnd" : "markerStart"];
      const id = /url\(["']?#([^"')]+)["']?\)/.exec(ref ?? "")?.[1];
      const mk = id && document.getElementById(id);
      if (!mk) return 0;
      const mw = Number(mk.getAttribute("markerWidth") ?? 0);
      const rx = Number(mk.getAttribute("refX") ?? 0);
      return Math.max(0, mw - rx);
    };
    const splitSubpaths = (node) => {
      if (node.tagName.toLowerCase() !== "path") return [node];
      const parts = (node.getAttribute("d") ?? "").trim().split(/(?=[Mm])/).filter((s) => s.trim());
      if (parts.length <= 1) return [node];
      let cur = { x: 0, y: 0 };
      const out = [];
      for (const raw of parts) {
        let d = raw.trim();
        if (d.startsWith("m")) {
          const m = /^m[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)([\s\S]*)$/.exec(d);
          if (!m) {
            for (const c of out) c.remove();
            return [node];
          }
          const nx = cur.x + Number(m[1]), ny = cur.y + Number(m[2]);
          const rest = m[3].trim();
          d = `M${nx} ${ny}${rest ? (/^[a-zA-Z]/.test(rest) ? ` ${rest}` : ` l ${rest}`) : ""}`;
        }
        const clone = document.createElementNS(svgNS, "path");
        clone.setAttribute("d", d);
        node.parentNode.appendChild(clone);
        const len = clone.getTotalLength();
        cur = len > 0 ? clone.getPointAtLength(len) : clone.getPointAtLength(0);
        out.push(clone);
      }
      return out;
    };
    const texts = [...document.querySelectorAll("text")].map((node) => ({
      label: node.textContent.trim().replace(/\s+/g, " ").slice(0, 40),
      box: rootBox(node),
    }));
    const arrowheads = [];
    const shaftEnds = [];
    const tempNodes = [];
    const out = [];
    for (const node of document.querySelectorAll("line, path, polyline, polygon")) {
      if (node.classList.contains("rule")) continue;
      const style = getComputedStyle(node);
      const m = node.getCTM();
      const parts = splitSubpaths(node);
      if (parts[0] !== node) tempNodes.push(...parts);
      const tag = node.tagName.toLowerCase();
      const isStroked = style.stroke && style.stroke !== "none" && (tag === "line" || style.fill === "none");
      const isFilled = tag !== "line" && style.fill && style.fill !== "none";
      for (const part of parts) {
        const box = rootBox(part, m);
        if (isFilled && !isStroked && box.width <= 20 && box.height <= 20 && box.width > 2 && box.height > 2) {
          arrowheads.push(box);
          continue;
        }
        if (!isStroked || typeof part.getTotalLength !== "function") continue;
        const len = part.getTotalLength();
        if (len < 12) continue;
        const p0 = xform(part.getPointAtLength(0), m);
        const p0n = xform(part.getPointAtLength(Math.min(2, len)), m);
        const p1 = xform(part.getPointAtLength(len), m);
        const p1n = xform(part.getPointAtLength(Math.max(0, len - 2)), m);
        const extend = (tip, prev, extra) => {
          const d = Math.hypot(tip.x - prev.x, tip.y - prev.y) || 1;
          return { x: tip.x + ((tip.x - prev.x) / d) * extra, y: tip.y + ((tip.y - prev.y) / d) * extra };
        };
        const s0 = extend(p0, p0n, markerOverhang(node, "marker-start"));
        const s1 = extend(p1, p1n, markerOverhang(node, "marker-end"));
        shaftEnds.push(
          { left: s0.x, right: s0.x, top: s0.y, bottom: s0.y },
          { left: s1.x, right: s1.x, top: s1.y, bottom: s1.y },
        );
        const steps = Math.max(4, Math.ceil(len / 8));
        for (let k = 0; k <= steps; k++) {
          const pt = xform(part.getPointAtLength((len * k) / steps), m);
          for (const { label, box: tb } of texts) {
            if (pt.x > tb.left + 1 && pt.x < tb.right - 1 && pt.y > tb.top + 1 && pt.y < tb.bottom - 1) {
              out.push(`connector crosses text: "${label}"`);
              break;
            }
          }
        }
      }
    }
    for (const n of tempNodes) n.remove();
    for (const { label, box } of texts) {
      if (box.left < 0 || box.top < 0 || box.right > w || box.bottom > h) {
        out.push(`text leaves the canvas: "${label}"`);
      }
    }
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const [a, b] = [texts[i].box, texts[j].box];
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 1 && y > 3) out.push(`text boxes overlap: "${texts[i].label}" / "${texts[j].label}"`);
      }
    }
    // Use filled arrowheads directly and skip shaft ends already covered by an arrowhead.
    const endpoints = [
      ...arrowheads,
      ...shaftEnds.filter((e) => !arrowheads.some((h) => boxGap(e, h) <= 6)),
    ];
    const gaps = [];
    for (const ep of endpoints) {
      let best = null;
      for (const { label, box } of texts) {
        const g = boxGap(ep, box);
        if (g < 0) out.push(`arrowhead crosses text: "${label}"`);
        else if (g < 24 && (!best || g < best.gap)) best = { label, gap: Math.round(g * 10) / 10 };
      }
      if (best) gaps.push(best);
    }
    return { findings: [...new Set(out)], clearances: gaps };
  });
  if (clearances.length > 0) {
    console.log(`${name} arrow-text gaps (u): ${clearances.map((g) => `"${g.label}"=${g.gap}`).join(", ")}`);
  }
  for (const finding of findings) fail(name, finding);
  await context.close();
}

await browser.close();
if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`ok: captures in ${outDir}`);
```

What the script establishes, and what remains for you:

- **Established mechanically:** the image decodes at its declared size, fits
  the narrow viewport, paints an opaque canvas, is not blank, makes no outside
  requests, has no text leaving the canvas or overlapping other text in the
  fonts of this machine, flags connectors or arrowheads crossing text, and logs
  visible endpoint-to-text gaps (including arrowheads and curved connectors) so
  you can verify uniform 12–14u clearance.
- **Established by opening the captures:** type is legible in the 360px
  render, every arrow reaches its destination without crossing a label, the
  dark render uses the dark palette (its corner pixel should be `22,21,19`),
  and the distinction between accents is still stated by words or shape.
- **Outside its reach:** fallback fonts on other platforms change text widths.
  Leave slack at the right edge of every label, and widen the check when the
  figure matters on Linux as well as macOS.

The dark media query inside an image follows the color scheme of the embedding
element. The harness opts in with `color-scheme: light dark`; a host page with
a manual theme toggle and no `color-scheme` declaration shows the light figure
on a dark page. The opaque paper canvas is what keeps that case readable.

Text boxes are measured by bounding box, which over-reports for diagonal or
tightly stacked labels. Treat an overlap finding as a prompt to look at the
capture, and clear it by moving the label when the capture agrees.

## Generated figures

A generator is warranted when the geometry is dense and repetitive enough that
derived coordinates prevent mistakes: many evenly spaced rails, a long chain of
identical nodes, a figure that must stay in step with a data table. One fork
and six labels are faster and clearer by hand.

- Name the generator after its output and keep them together:
  `assets/0009-slug.svg` and `assets/0009-slug.diagram.ts`.
- Target Node 24+ so the `.ts` file runs directly (`node
  assets/0009-slug.diagram.ts`) with built-in modules only. It writes the SVG
  beside itself.
- Keep output deterministic: no timestamps, random values, or locale-dependent
  formatting, and round coordinates to a fixed precision.
- Keep composition in the author's hands. Helpers may centralize the token
  block, XML escaping, and repeated marks such as arrowheads; paths, positions,
  and reading order stay explicit in the generator.
- Begin the output with a comment naming its source, for example
  `<!-- Generated by 0009-slug.diagram.ts; edit the generator. -->`, placed
  after the root's `<title>` and `<desc>`.
- The zero-diff check regenerates and compares against the committed file:

  ```bash
  node docs/rfcs/assets/0009-slug.diagram.ts
  git diff --exit-code -- docs/rfcs/assets/0009-slug.svg
  ```

The generated SVG passes the same static contract and the same `<img>`
verification as a hand-authored one.
