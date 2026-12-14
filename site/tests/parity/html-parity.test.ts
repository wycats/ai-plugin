import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { Marked } from 'marked';
import { parse, parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { expect, test } from 'vitest';
import { compileBook } from '../../compiler/compile.ts';
import { storySource } from '../../compiler/routes.ts';
import compat from '../fixtures/legacy-redirects.json' with { type: 'json' };

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
const repo = path.resolve(import.meta.dirname, '../../..');
const output = path.resolve(repo, 'out/reading-site');
const book = compileBook({ repoDir: repo });
const story = book.pages[0];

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

function canonicalStoryParagraphs() {
  const { content: md } = matter(readFileSync(path.join(repo, storySource), 'utf8'));
  const html = new Marked().parse(md) as string;
  return elements(parseFragment(html)).filter(e => e.tagName === 'p').map(text);
}

test('published inventory matches compiled routes and excludes assets README and source paths', () => {
  const files = readdirSync(output, { recursive: true, encoding: 'utf8' }).map(f => f.split(path.sep).join('/'));
  expect(files.filter(f => f.endsWith('.html') && !f.startsWith('type-study/')).sort())
    .toEqual(book.pages.map(p => p.route.physicalFile).sort());
  expect(files.some(f => f.endsWith('README.md') && f.startsWith('assets/'))).toBe(false);

  const sourceFiles = readdirSync(path.resolve(repo, 'site/assets'), { recursive: true, withFileTypes: true })
    .filter(e => e.isFile() && e.name !== 'README.md')
    .map(e => 'assets/' + path.relative(path.resolve(repo, 'site/assets'), path.join(e.parentPath, e.name)).split(path.sep).join('/'));
  for (const asset of sourceFiles) expect(files).toContain(asset);

  // Neither published HTML nor Kit __data.json may leak internal repository source paths.
  for (const file of files.filter(f => (f.endsWith('.html') || f.endsWith('__data.json')) && !f.startsWith('type-study/'))) {
    const raw = readFileSync(path.join(output, file), 'utf8');
    expect(raw, file).not.toMatch(/instructions\/building-together\.instructions\.md/);
    expect(raw, file).not.toMatch(/(?<!\/blob\/main\/)skills\/(?:stances|workflows)\/[a-z0-9-]+\/SKILL\.md/);
  }
});

for (const page of book.pages) {
  test(page.route.publicUrl, () => {
    const html = readFileSync(path.join(output, page.route.physicalFile), 'utf8');
    const doc = parse(html, { scriptingEnabled: false });
    const [body] = tag(doc, 'body');
    const [article] = tag(body, 'article');
    const meta = (key: string) => attr(tag(doc, 'meta').find(e =>
      attr(e, 'name') === key || attr(e, 'property') === key)!, 'content');
    const canonical = page.pageMeta.canonical;

    expect(text(tag(doc, 'title')[0])).toBe(page.pageMeta.titleTag);
    expect(text(tag(article, 'h1')[0])).toBe(page.title);
    expect(meta('description')).toBe(page.pageMeta.description);
    expect(meta('og:title')).toBe(page.pageMeta.og.title);
    expect(meta('og:description')).toBe(page.pageMeta.og.description);
    expect(meta('og:url')).toBe(canonical);
    expect(href(tag(doc, 'link').find(e => attr(e, 'rel') === 'canonical')!)).toBe(canonical);
    expect(meta('og:type')).toBe('article');
    expect(meta('og:site_name')).toBe(story.title);
    expect(meta('og:image')).toBe(page.pageMeta.og.image);
    expect(meta('twitter:card')).toBe('summary_large_image');
    expect(attr(body, 'class')?.split(' ')).toEqual(page.bodyClasses);
    expect(attr(body, 'data-note-layout')).toBe('inline');
    expect(label(article, 'reading-kind') || null).toBe(page.readingKind);

    if (page.role === 'story') {
      const passages = tag(article, 'p').filter(e => has(e, 'id') || named(e, 'passage').length);
      expect(passages.map(text)).toEqual(canonicalStoryParagraphs());
      expect(passages.map(e => attr(e, 'id') ?? attr(e.parentNode as Element, 'id')))
        .toEqual(Object.keys(book.passages));
      expect(book.returnAnchor).toBe(compat.returnAnchor);
      for (const name of ['note-toggle', 'open-map']) expect(has(named(article, name)[0], 'hidden')).toBe(true);
      expect(has(named(article, 'marginal-note')[0], 'hidden')).toBe(false);
    }

    expect(named(article, 'beside-question').map(e => ({
      id: attr(e, 'data-question'), question: label(e, 'beside-text'), role: label(e, 'beside-role'),
    }))).toEqual(page.besideQuestions);

    const questions = named(body, 'question');
    const expectedOpen = book.entrancesFor.get(page.route.publicUrl)?.slice(0, 1).map(q => 'question-' + q.id) ?? [];
    expect(questions.filter(e => has(e, 'open')).map(e => attr(e, 'id'))).toEqual(expectedOpen);
    expect(questions.map(e => attr(e, 'id'))).toEqual(book.entrances.map(q => 'question-' + q.id));

    const allHidden = (key: string) => elements(body).filter(e => has(e, key)).every(e => has(e, 'hidden'));
    expect(has(named(body, 'paper-choice')[0], 'hidden')).toBe(true);
    expect(has(named(body, 'contents-toggle')[0], 'hidden')).toBe(true);
    expect(allHidden('data-beside')).toBe(true);
    expect(allHidden('data-contents-door')).toBe(true);
    expect(allHidden('data-origin')).toBe(true);

    const expectedIndexLinks = book.indexGroups.flatMap(g => g.entries.flatMap(entry =>
      [entry.publicUrl, ...entry.locators.map(l => l.href), ...entry.see.map(l => l.href)]));
    const [plain] = named(tag(body, 'noscript').at(-1)!, 'plain-index');
    const [index] = named(body, 'contents-index');
    expect(tag(plain, 'a').map(href)).toEqual(['/', ...expectedIndexLinks]);
    expect(tag(index, 'a').map(href)).toEqual(expectedIndexLinks);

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
