import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { expect, test } from 'vitest';
import baseline from '../fixtures/baseline.json' with { type: 'json' };

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
const output = path.resolve(import.meta.dirname, '../../../out/reading-site');
const story = baseline.pages.find(p => p.publicUrl === '/')!;
const targets = new Map(baseline.pages.map(p => [p.legacyFile, p.publicUrl]));
const clean = (href: string) => href.replace(/^[^?#]+/, file => targets.get(file) ?? file);
const physical = (url: string) => (url.slice(1) || 'index') + '.html';

function elements(root: Node): Element[] {
  const result: Element[] = [];
  function visit(node: Node) {
    if ('tagName' in node) result.push(node);
    if ('childNodes' in node) node.childNodes.forEach(visit);
  }
  visit(root);
  return result;
}

function content(node: Node): string {
  if ('value' in node) return node.value;
  return 'childNodes' in node ? node.childNodes.map(content).join('') : '';
}

const text = (node: Node) => content(node).replace(/\s+/g, ' ').trim();
const attr = (node: Element, key: string) => node.attrs.find(a => a.name === key)?.value;
const has = (node: Element, key: string) => attr(node, key) !== undefined;
const tag = (root: Node, name: string) => elements(root).filter(e => e.tagName === name);
const named = (root: Node, name: string) => elements(root).filter(e => attr(e, 'class')?.split(' ').includes(name));
const label = (root: Node, name: string) => named(root, name).map(text)[0] ?? '';
const href = (e: Element) => attr(e, 'href')!;

test('published inventory', () => {
  expect(baseline.pages).toHaveLength(24);
  const files = readdirSync(output, { recursive: true, encoding: 'utf8' }).map(f => f.split(path.sep).join('/'));
  expect(files.filter(f => f.endsWith('.html') && !f.startsWith('type-study/')).sort())
    .toEqual(baseline.pages.map(p => physical(p.publicUrl)).sort());
  for (const asset of baseline.assets) expect(files).toContain('assets/' + asset);
  expect(files.some(f => f.endsWith('README.md') && f.startsWith('assets/'))).toBe(false);
});

for (const page of baseline.pages) {
  test(page.publicUrl, () => {
    const html = readFileSync(path.join(output, physical(page.publicUrl)), 'utf8');
    const doc = parse(html, { scriptingEnabled: false });
    const [body] = tag(doc, 'body');
    const [article] = tag(body, 'article');
    const meta = (key: string) => attr(tag(doc, 'meta').find(e =>
      attr(e, 'name') === key || attr(e, 'property') === key)!, 'content');
    const canonical = new URL(page.publicUrl, story.legacyCanonical).href;
    expect(text(tag(doc, 'title')[0])).toBe(page.titleTag);
    expect(text(tag(article, 'h1')[0])).toBe(page.h1);
    expect(meta('description')).toBe(page.description);
    expect(meta('og:title')).toBe(page.ogTitle);
    expect(meta('og:description')).toBe(page.ogDescription);
    expect(meta('og:url')).toBe(canonical);
    expect(href(tag(doc, 'link').find(e => attr(e, 'rel') === 'canonical')!)).toBe(canonical);
    expect(meta('og:type')).toBe('article');
    expect(meta('og:site_name')).toBe(story.h1);
    expect(meta('og:image')).toBe(story.legacyCanonical + 'assets/illustrations/diagram-recomposed-light.png');
    expect(meta('og:image:width')).toBe('1536');
    expect(meta('og:image:height')).toBe('1024');
    expect(meta('og:image:alt')).toBeTruthy();
    expect(meta('twitter:card')).toBe('summary_large_image');
    expect(attr(body, 'class')?.split(' ')).toEqual(page.bodyClasses);
    expect(attr(body, 'data-note-layout')).toBe('inline');
    expect(label(article, 'reading-kind') || null).toBe(page.readingKind);
    // The fixture captured h1–h3. The legacy edition also has two h4s.
    const headings = [...page.headings];
    if (page.publicUrl === '/readings/architectural-distillation') {
      const after = headings.findIndex(h => h.id === '2-articulate-the-learned-model') + 1;
      headings.splice(after, 0,
        { tag: 'h4', id: 'write-the-account', sectionNumber: null, text: 'Write the account' },
        { tag: 'h4', id: 'test-what-the-account-explains', sectionNumber: null, text: 'Test what the account explains' });
    }
    expect(elements(article).filter(e => /^h[1-6]$/.test(e.tagName)).map(e => ({
      tag: e.tagName, id: attr(e, 'id'), sectionNumber: attr(e, 'data-section-number') ?? null, text: text(e),
    }))).toEqual(headings);
    if (page.storyParagraphs) {
      const passages = tag(article, 'p').filter(e => has(e, 'id') || named(e, 'passage').length);
      expect(passages).toHaveLength(24);
      expect(passages.map(e => ({ id: attr(e, 'id') ?? attr(e.parentNode as Element, 'id'), text: text(e) })))
        .toEqual(page.storyParagraphs);
      for (const name of ['note-toggle', 'open-map']) expect(has(named(article, name)[0], 'hidden')).toBe(true);
      expect(has(named(article, 'marginal-note')[0], 'hidden')).toBe(false);
    }
    expect(named(article, 'beside-question').map(e => ({
      id: attr(e, 'data-question'), question: label(e, 'beside-text'), role: label(e, 'beside-role'),
    }))).toEqual(page.besideQuestions);
    const questions = named(body, 'question');
    expect(questions.filter(e => has(e, 'open')).map(e => attr(e, 'id'))).toEqual(page.openQuestions);
    expect(questions.map(e => ({
      id: attr(e, 'id'), passage: attr(e, 'data-passage'), text: label(e, 'question-text'),
      situation: label(e, 'question-situation'), hasPlate: !!named(e, 'question-plate').length,
      readingLinks: tag(e, 'a').filter(a => href(a).includes('?question=')).map(a => ({ href: href(a), text: text(a) })),
      alsoInButtons: tag(e, 'button').map(b => ({ target: attr(b, 'data-open-question'), text: text(b) })),
    }))).toEqual(story.questions!.map(q => ({
      ...q, readingLinks: q.readingLinks.map(link => ({ ...link, href: clean(link.href) })),
    })));
    const allHidden = (key: string) => elements(body).filter(e => has(e, key)).every(e => has(e, 'hidden'));
    expect({
      paperChoice: has(named(body, 'paper-choice')[0], 'hidden'),
      contentsToggle: has(named(body, 'contents-toggle')[0], 'hidden'),
      besideButtonsAllHidden: allHidden('data-beside'),
      contentsDoorsAllHidden: allHidden('data-contents-door'),
      originContainersAllHidden: allHidden('data-origin'),
    }).toEqual(page.hiddenControls);

    // The old capture parsed noscript as raw text. Derive its actual link
    // sequence from the same frozen groups as the Contents index.
    const expected = story.indexGroups!.flatMap(g => g.entries.flatMap(entry =>
      [entry.publicUrl, ...entry.locators.map(l => clean(l.href)), ...entry.see.map(l => clean(l.href))]));
    const [plain] = named(tag(body, 'noscript').at(-1)!, 'plain-index');
    const [index] = named(body, 'contents-index');
    expect(tag(plain, 'a').map(href)).toEqual(['/', ...expected]);
    expect(tag(index, 'a').map(href)).toEqual(expected);
    for (const section of [plain, index]) {
      expect(named(section, 'index-group').map(group => ({
        heading: text(tag(group, 'h4')[0]),
        entries: tag(group, 'li').map(row => ({ title: label(row, 'entry-title'), gloss: label(row, 'index-gloss') })),
      }))).toEqual(story.indexGroups!.map(g => ({
        heading: g.heading, entries: g.entries.map(({ title, gloss }) => ({ title, gloss })),
      })));
    }
    const ids = elements(doc).filter(e => has(e, 'id')).map(e => attr(e, 'id'));
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of elements(doc)) {
      for (const { name, value } of e.attrs) {
        if (!['src', 'href', 'data-art', 'data-art-link'].includes(name)) continue;
        expect(value).not.toMatch(/^(?:file:|[a-z]:[\\/]|\/(?:Users|home|tmp)\/|https?:\/\/(?:localhost|127\.))/i);
        const url = new URL(value, canonical);
        if (url.origin === new URL(canonical).origin) {
          expect(value).toMatch(/^(?:\/|#|https:\/\/ai\.wycats\.dev\/)/);
          expect(url.pathname).not.toMatch(/\.html/i);
        }
      }
    }
  });
}
