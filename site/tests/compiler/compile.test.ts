import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import matter from 'gray-matter';
import { Marked } from 'marked';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { expect, test } from 'vitest';
import { checkSite } from '../../compiler/check.ts';
import { compileBook } from '../../compiler/compile.ts';
import { vercelConfig } from '../../compiler/deployment.ts';
import { resolveGuide } from '../../compiler/guide.ts';
import { markPhrase } from '../../compiler/marginalia.ts';
import { questions } from '../../compiler/questions.ts';
import { addReading, createManifest, isReadingSource, storySource } from '../../compiler/routes.ts';
import type { CompiledPage } from '../../compiler/types.ts';
import compat from '../fixtures/legacy-redirects.json' with { type: 'json' };

const repo = path.resolve(import.meta.dirname, '../../..');
const book = compileBook();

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
          + `<h2 id="${n.id}-title">${n.title}</h2>`;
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

function canonicalStoryParagraphs() {
  const { content } = matter(fs.readFileSync(path.join(repo, storySource), 'utf8'));
  const marked = new Marked();
  const html = marked.parse(content) as string;
  return elements(parseFragment(html)).filter(n => n.tagName === 'p').map(normalized);
}

test('every published legacy address remains mapped and every compiled route has clean metadata and destinations', () => {
  expect(book.pages.length).toBeGreaterThanOrEqual(compat.redirects.length);
  for (const { legacyFile, publicUrl } of compat.redirects) {
    const page = book.pages.find(p => p.route.publicUrl === publicUrl);
    expect(page, publicUrl).toBeDefined();
    expect(page!.route.legacyRedirects).toContain('/' + legacyFile);
  }
  expect(book.manifest.carryable).toEqual(new Set(book.pages.filter(p => p.role !== 'story').map(p => p.route.publicUrl)));
  for (const page of book.pages) {
    const { pageMeta, route } = page;
    expect(route.sourcePath).not.toMatch(/\\|^\//);
    expect(route.physicalFile).toBe(route.publicUrl === '/' ? 'index.html' : route.publicUrl.slice(1) + '.html');
    expect(page.title.length).toBeGreaterThan(0);
    const canonical = 'https://ai.wycats.dev' + route.publicUrl;
    expect(pageMeta.canonical).toBe(canonical);
    expect(pageMeta.og.url).toBe(canonical);
    expect(pageMeta.description.length).toBeGreaterThan(0);
    const nodes = elements(parseFragment(article(page)));
    for (const node of nodes) {
      const href = attr(node, 'href');
      if (!href || /^https?:/.test(href)) continue;
      expect(href).not.toContain('.html');
      const { pathname } = new URL(href, canonical);
      expect(book.manifest.byUrl.has(pathname), href).toBe(true);
    }
  }
});

test('all canonical story paragraphs survive verbatim in order with origins and the note attached', () => {
  const page = book.pages[0];
  if (page.role !== 'story') throw new Error('Missing story');
  expect(page.blocks.map(b => b.type)).toEqual(['prose', 'opening', 'prose', 'annotation', 'prose', 'return', 'prose']);
  expect(book.returnAnchor).toBe(compat.returnAnchor);
  const paragraphs = elements(parseFragment(article(page))).filter(n => n.tagName === 'p');
  const expected = canonicalStoryParagraphs();
  expect(paragraphs.map(normalized)).toEqual(expected);
  expect(Object.keys(book.passages)).toEqual(paragraphs.map(p => attr(p, 'id')));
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
    expect(href).toContain(`?from=${compat.returnAnchor}&note=${compat.returnAnchor}`);
  }
  citations.get('/readings/interpretive-synthesis')!.push(note.id);
  expect(book.citations).toEqual(citations);
});

test('every question resolves cleanly and every canonical reading appears once in the index', () => {
  expect(book.entrances).toHaveLength(questions.length);
  for (const entrance of book.entrances) {
    expect(Object.hasOwn(book.passages, entrance.passage)).toBe(true);
    expect(entrance.guide.readings.length).toBeGreaterThan(0);
    for (const unit of entrance.guide.units) {
      if (unit.quote) expect(unit.quote.href).toBe(`/?resume=${unit.quote.passage}#${unit.quote.passage}`);
      expect(book.manifest.byUrl.has(unit.note.publicUrl)).toBe(true);
    }
  }
  const canonicalReadings = book.pages.filter(p => p.role === 'reading').map(p => p.route.publicUrl).sort();
  const indexed = book.indexGroups.flatMap(g => g.entries.map(e => e.publicUrl));
  expect(new Set(indexed).size).toBe(indexed.length);
  expect(indexed.toSorted()).toEqual(canonicalReadings);
  for (const entry of book.indexGroups.flatMap(g => g.entries)) {
    expect(entry.locators.length + entry.see.length, entry.title).toBeGreaterThan(0);
  }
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
    expect((await checkSite(dir)).pages).toBe(book.pages.length);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('new readings get stable slugs without recycling a published redirect', () => {
  const manifest = createManifest();
  expect(isReadingSource('skills/stances/new-one/SKILL.md')).toBe(true);
  expect(isReadingSource('skills/workflows/recon/SKILL.md')).toBe(true);
  expect(isReadingSource('agents/editorial-reader.agent.md')).toBe(false);
  expect(isReadingSource('docs/setup.md')).toBe(false);
  expect(addReading(manifest, 'skills/stances/new-one/SKILL.md')).toMatchObject({
    publicUrl: '/readings/new-one', legacyRedirects: [],
  });
  expect(addReading(manifest, 'skills/workflows/recon/SKILL.md').legacyRedirects).toEqual(['/reference-8.html']);
  expect(() => addReading(manifest, 'skills/workflows/new-one/SKILL.md')).toThrow(/collision/);
  expect(() => addReading(manifest, 'agents/editorial-reader.agent.md')).toThrow(/Invalid reading source path/);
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

test('non-reading repository links from readings rewrite to GitHub without entering the book', () => {
  withSources(repoDir => {
    const agent = path.join(repoDir, 'agents/editorial-reader.agent.md');
    fs.mkdirSync(path.dirname(agent), { recursive: true });
    fs.writeFileSync(agent, '---\nname: editorial-reader\ndescription: Reader\n---\nNo H1 heading here.\n');
    const story = path.join(repoDir, book.pages[0].route.sourcePath);
    fs.writeFileSync(story, fs.readFileSync(story, 'utf8').replace('As we build',
      '[As we build](../skills/workflows/release-check/SKILL.md "composition:reference")'));
    const workflow = path.join(repoDir, 'skills/workflows/release-check/SKILL.md');
    fs.mkdirSync(path.dirname(workflow), { recursive: true });
    fs.writeFileSync(workflow, [
      '---',
      'name: release-check',
      'description: Verify a release.',
      'metadata:',
      '  wycats.kind: workflow',
      '---',
      '# Release Check',
      '',
      'Consult [Editorial Reader](../../../agents/editorial-reader.agent.md "composition:reference"),',
      '[Setup](../../../docs/setup.md#install-in-codex), and',
      '[Secondary](../secondary-flow/SKILL.md "composition:reference").',
    ].join('\n'));
    const secondary = path.join(repoDir, 'skills/workflows/secondary-flow/SKILL.md');
    fs.mkdirSync(path.dirname(secondary), { recursive: true });
    fs.writeFileSync(secondary, [
      '---',
      'name: secondary-flow',
      'description: Supporting workflow.',
      'metadata:',
      '  wycats.kind: workflow',
      '---',
      '# Secondary Flow',
      '',
      'Supporting steps.',
    ].join('\n'));

    const next = compileBook({ repoDir });
    expect(next.manifest.bySource.has('agents/editorial-reader.agent.md')).toBe(false);
    expect(next.manifest.bySource.has('docs/setup.md')).toBe(false);
    expect(next.manifest.byUrl.has('/readings/agents')).toBe(false);
    expect(next.manifest.bySource.has('skills/workflows/release-check/SKILL.md')).toBe(true);
    expect(next.manifest.bySource.has('skills/workflows/secondary-flow/SKILL.md')).toBe(true);

    const rendered = article(next.pages.find(p => p.route.publicUrl === '/readings/release-check')!);
    expect(rendered).toContain('href="https://github.com/wycats/ai-plugin/blob/main/agents/editorial-reader.agent.md"');
    expect(rendered).toContain('href="https://github.com/wycats/ai-plugin/blob/main/docs/setup.md#install-in-codex"');
    expect(rendered).not.toContain('title="composition:reference"');
    expect(rendered).toContain('href="/readings/secondary-flow" title="secondary-flow"');
    const secondaryEntry = next.indexGroups.flatMap(g => g.entries).find(e => e.publicUrl === '/readings/secondary-flow');
    expect(secondaryEntry?.see).toEqual([{ href: '/readings/release-check', label: 'Release Check' }]);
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
