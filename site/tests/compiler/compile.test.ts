import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { expect, test } from 'vitest';
import { checkSite } from '../../compiler/check.ts';
import { compileBook } from '../../compiler/compile.ts';
import { vercelConfig } from '../../compiler/deployment.ts';
import { resolveGuide } from '../../compiler/guide.ts';
import { markPhrase } from '../../compiler/marginalia.ts';
import { questions } from '../../compiler/questions.ts';
import { addReading, createManifest } from '../../compiler/routes.ts';
import type { CompiledPage } from '../../compiler/types.ts';
import baseline from '../fixtures/baseline.json' with { type: 'json' };

const repo = path.resolve(import.meta.dirname, '../../..');
const book = compileBook();
const story = baseline.pages[0];
const routes = new Map(baseline.pages.map(p => [p.legacyFile, p.publicUrl]));

function clean(href: string) {
  const [file, query] = href.split('?');
  return routes.get(file) + (query ? '?' + query : '');
}

// Project only the canonical nodes and the illuminated title into article order.
function article(page: CompiledPage) {
  if (page.role !== 'story') return page.titleHtml + page.introHtml + page.restHtml;
  return page.blocks.map(block => {
    switch (block.type) {
      case 'opening': return block.copyHtml;
      case 'return': return block.reflectionHtml;
      case 'prose': return block.html;
      case 'annotation': {
        const n = block.note;
        return `<p id="${n.id}">${n.beforeHtml}${n.anchorHtml}${n.afterHtml}</p>`
          + `<h2 id="${n.id}-title">${n.title.slice(1)}</h2>`;
      }
    }
  }).join('');
}

type Node = DefaultTreeAdapterMap['node'];
function elements(node: Node): DefaultTreeAdapterMap['element'][] {
  return [...('tagName' in node ? [node] : []), ...('childNodes' in node ? node.childNodes.flatMap(elements) : [])];
}
function text(node: Node): string {
  return 'value' in node ? node.value : 'childNodes' in node ? node.childNodes.map(text).join('') : '';
}
const normalized = (node: Node) => text(node).replace(/\s+/g, ' ').trim();
const attr = (node: DefaultTreeAdapterMap['element'], name: string) => node.attrs.find(a => a.name === name)?.value;

test('the frozen catalog, page copy, headings, metadata and memberships survive the address change', () => {
  expect(book.pages).toHaveLength(baseline.pageCount);
  expect(book.manifest.carryable).toEqual(new Set(baseline.pages.slice(1).map(p => p.publicUrl)));
  for (const expected of baseline.pages) {
    const page = book.pages.find(p => p.route.publicUrl === expected.publicUrl)!;
    const { pageMeta, route } = page;
    expect(route.legacyRedirects).toEqual(['/' + expected.legacyFile]);
    expect(route.sourcePath).not.toMatch(/\\|^\//);
    expect(route.physicalFile).toBe(route.publicUrl === '/' ? 'index.html' : route.publicUrl.slice(1) + '.html');
    expect(page.title).toBe(expected.h1);
    expect(page.bodyClasses).toEqual(expected.bodyClasses);
    expect(page.readingKind).toBe(expected.readingKind);
    expect(page.besideQuestions).toEqual(expected.besideQuestions);
    expect(book.entrancesFor.get(route.publicUrl)?.slice(0, 1).map(q => 'question-' + q.id)).toEqual(expected.openQuestions);
    const canonical = 'https://ai.wycats.dev' + expected.publicUrl;
    expect(pageMeta).toMatchObject({
      titleTag: expected.titleTag, description: expected.description, canonical,
      og: { title: expected.ogTitle, description: expected.ogDescription, url: canonical },
    });
    const nodes = elements(parseFragment(article(page)));
    // The fixture records h1–h3. Architectural Distillation also has two h4s.
    if (route.slug === 'architectural-distillation') {
      expect(nodes.filter(n => n.tagName === 'h4').map(normalized)).toEqual([
        'Write the account', 'Test what the account explains',
      ]);
    }
    const headings = nodes.filter(n => /^h[1-3]$/.test(n.tagName)).map(n => ({
      tag: n.tagName, id: attr(n, 'id'), sectionNumber: attr(n, 'data-section-number') ?? null, text: normalized(n),
    }));
    expect(headings, page.title).toEqual(expected.headings);
    expect(page.sections.map(s => s.id)).toEqual(expected.headings.filter(h =>
      h.tag === 'h2' && h.id !== baseline.returnAnchor + '-title').map(h => h.id));
    for (const node of nodes) {
      const href = attr(node, 'href');
      if (!href || /^https?:/.test(href)) continue;
      expect(href).not.toContain('.html');
      const { pathname } = new URL(href, canonical);
      expect(book.manifest.byUrl.has(pathname), href).toBe(true);
    }
  }
});

test('all canonical paragraphs remain in order, with their own origins and the note attached', () => {
  const page = book.pages[0];
  if (page.role !== 'story') throw new Error('Missing story');
  expect(page.blocks.map(b => b.type)).toEqual(['prose', 'opening', 'prose', 'annotation', 'prose', 'return', 'prose']);
  expect(book.returnAnchor).toBe(baseline.returnAnchor);
  expect(book.passages).toEqual(baseline.passages);
  const paragraphs = elements(parseFragment(article(page))).filter(n => n.tagName === 'p');
  expect(paragraphs).toHaveLength(baseline.passageCount);
  expect(paragraphs.map(p => ({ id: attr(p, 'id'), text: normalized(p) }))).toEqual(story.storyParagraphs);
  const citations = new Map<string, string[]>();
  for (const p of paragraphs) {
    for (const a of elements(p).filter(n => n.tagName === 'a')) {
      const href = attr(a, 'href')!;
      if (!href.startsWith('/readings/')) continue;
      const { pathname, search } = new URL(href, 'https://example.org');
      const id = attr(p, 'id')!;
      expect(search).toBe('?from=' + id);
      citations.set(pathname, [...(citations.get(pathname) ?? []), id]);
    }
  }
  const note = page.blocks.find(b => b.type === 'annotation')!.note;
  for (const href of [note.stanceHref, ...Object.values(note.relationship)]) {
    expect(href).toContain('?from=result-understanding&note=result-understanding');
  }
  citations.get('/readings/interpretive-synthesis')!.push(note.id);
  expect(book.citations).toEqual(citations);
});

test('guide phrases, headings, onward links and other encounters follow the frozen order', () => {
  const actual = book.entrances.map(({ id, question, situation, passage, plate, guide }) => {
    const readingLinks = [];
    if (guide.main) readingLinks.push({ href: guide.main.href, text: guide.main.title });
    for (const { note, quote, paragraphs } of guide.units) {
      if (quote) expect(quote.href).toBe('/?resume=' + quote.passage + '#' + quote.passage);
      for (const part of [...(quote?.segments ?? []), ...paragraphs.flat()]) {
        if ('phrase' in part) readingLinks.push({ href: note.href, text: part.phrase });
      }
      readingLinks.push({ href: note.href, text: note.title });
    }
    if (guide.next) readingLinks.push(guide.next);
    return { id: 'question-' + id, passage, text: question, situation, hasPlate: !!plate,
      readingLinks, alsoInButtons: guide.readings.flatMap(r => r.alsoIn) };
  });
  expect(actual).toEqual(story.questions!.map(q => ({
    ...q, readingLinks: q.readingLinks.map(link => ({ ...link, href: clean(link.href) })),
  })));
});

test('the index retains group order, glosses, first locators and see links', () => {
  const actual = book.indexGroups.map(({ heading, entries }) => ({
    heading, entries: entries.map(entry => ({
      ...entry, locators: entry.locators.map(({ label, href }) => ({ label, href })),
    })),
  }));
  const links = (items: { label: string; href: string }[]) => items.map(item => ({ ...item, href: clean(item.href) }));
  expect(actual).toEqual(story.indexGroups!.map(group => ({
    heading: group.heading, entries: group.entries.map(({ title, publicUrl, gloss, locators, see }) =>
      ({ title, publicUrl, gloss, locators: links(locators), see: links(see) })),
  })));
});

test('editorial handoffs stay outside the catalog', () => {
  const trying = article(book.pages.find(p => p.route.publicUrl === '/trying')!);
  expect(trying).toContain('href="/readings/recon"');
  expect(trying).toContain('href="/#working-through-a-change"');
  expect(trying).toContain('https://github.com/wycats/ai-plugin/blob/main/docs/setup.md#install-in-codex');
  const style = article(book.pages.find(p => p.route.publicUrl === '/style')!);
  expect(style).toContain('https://github.com/wycats/ai-plugin/blob/main/QUALITY.md');
  expect(style).toContain('/blob/main/skills/stances/reader-orientation/SKILL.md#');
  expect(fs.readFileSync(path.join(repo, 'README.md'), 'utf8')).toMatch(/^## Setup\s*$/m);
});

test('all compiled articles resolve through the generated deployment rules', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'articles-'));
  try {
    fs.writeFileSync(path.join(dir, 'vercel.json'), JSON.stringify(vercelConfig(book.manifest)));
    for (const page of book.pages) {
      const file = path.join(dir, page.route.physicalFile);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const { canonical, og } = page.pageMeta;
      fs.writeFileSync(file, `<link rel="canonical" href="${canonical}"><meta property="og:url" content="${og.url}">` + article(page));
    }
    expect((await checkSite(dir)).pages).toBe(baseline.pageCount);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('new readings get stable slugs without recycling a published redirect', () => {
  const manifest = createManifest();
  expect(addReading(manifest, 'skills/stances/new-one/SKILL.md')).toMatchObject({
    publicUrl: '/readings/new-one', legacyRedirects: [],
  });
  expect(addReading(manifest, 'skills/workflows/recon/SKILL.md').legacyRedirects).toEqual(['/reference-8.html']);
  expect(() => addReading(manifest, 'skills/workflows/new-one/SKILL.md')).toThrow(/collision/);
});

test('the annotation preserves whitespace and requires one literal match', () => {
  expect(markPhrase('Before a\n  phrase. After', 'a phrase.', 'id')).toEqual({
    beforeHtml: 'Before ', anchorHtml: 'a\n  phrase.', afterHtml: ' After',
  });
  expect(() => markPhrase('phrase!', 'phrase.', 'id')).toThrow(/found 0/);
  expect(() => markPhrase('same same', 'same', 'id')).toThrow(/found 2/);
});

function withSources(run: (repoDir: string) => void) {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edition-'));
  try {
    for (const file of [...book.manifest.bySource.keys(), 'docs/setup.md', 'docs/antigravity.md',
      'docs/persistent-guidance.md', 'QUALITY.md']) {
      fs.cpSync(path.join(repo, file), path.join(repoDir, file));
    }
    run(repoDir);
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
  }
}

test('a new first link preserves hashes, existing redirects and reading arrival checks', () => {
  withSources(repoDir => {
    const file = path.join(repoDir, book.pages[0].route.sourcePath);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('As we build',
      '[As we build](../skills/stances/new-one/SKILL.md#details)'));
    const skill = path.join(repoDir, 'skills/stances/new-one/SKILL.md');
    fs.mkdirSync(path.dirname(skill));
    fs.writeFileSync(skill, '# New one\n\nA reading.\n\n## Details');
    const next = compileBook({ repoDir });
    expect(article(next.pages[0])).toContain('href="/readings/new-one?from=passage-1#details"');
    expect(next.citations.get('/readings/new-one')).toEqual(['passage-1']);
    expect(next.manifest.byUrl.get('/readings/recon')?.legacyRedirects).toEqual(['/reference-8.html']);
    fs.writeFileSync(skill, 'Intro before title.\n\n# New one');
    expect(() => compileBook({ repoDir })).toThrow(/must open with its title/);
  });
});

test('Trying rejects changed quotations and missing handoff sections', () => {
  withSources(repoDir => {
    const file = path.join(repoDir, 'site/TRYING.md');
    const source = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, source.replace('“Use the', '“Invent the'));
    expect(() => compileBook({ repoDir })).toThrow(/is not in docs\/setup.md/);
    fs.writeFileSync(file, source.replace('#install-in-codex', '#missing-section'));
    expect(() => compileBook({ repoDir })).toThrow(/has no section #missing-section/);
  });
});

test('an excerpt needs one passage and the exact source link', () => {
  const question = questions[0];
  const context = {
    sourcePage: (source: string) => ({ title: source, publicUrl: source }),
    story: { find: () => ['p'], links: () => [], placeName: () => 'Chapter' },
  };
  expect(() => resolveGuide(question, context)).toThrow(/essay's own link/);
  for (const matches of [[], ['p', 'q']]) {
    const story = { ...context.story, find: (_: string, text: string) => text === question.cue.text ? ['p'] : matches };
    expect(() => resolveGuide(question, { ...context, story })).toThrow(/excerpt must occur once/);
  }
});
