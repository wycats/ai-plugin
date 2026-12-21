import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { Marked, type Token, type Tokens } from 'marked';
import { buildPageMeta, kinds, repositoryUrl, resumeHref } from './edition.ts';
import { resolveGuide } from './guide.ts';
import { composeIllustrations } from './illustrations.ts';
import { annotation, marginalNote } from './marginalia.ts';
import { questions } from './questions.ts';
import { addEditorial, addReading, createManifest, isReadingSource, styleSource, tryingSource } from './routes.ts';
import type {
  CompiledEdition, CompiledPage, IndexEntry, IndexGroup, PassageMeta,
  QuestionEntrance, RouteEntry, RouteManifest, SectionHeading,
} from './types.ts';

const headingId = (text: string) => text.toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ +/g, '-');
const spaced = (text: string) => text.replace(/\s+/g, ' ');

export function headingIds(source: string) {
  return new Set([...matter(source).content.matchAll(/^#{1,6} (.+)$/gm)].map(([, title]) => headingId(title)));
}

export function checkQuotation(text: string, credit: string | undefined, read: (source: string) => string) {
  const words = /“([\s\S]+)”/.exec(text)?.[1];
  if (!credit || !words) throw new Error('Trying the plugin: a quotation needs quotation marks and a linked credit');
  if (!spaced(read(credit).replace(/^>\s?/gm, '')).includes(spaced(words))) {
    throw new Error(`Trying the plugin: “${spaced(words)}” is not in ${credit}`);
  }
}

function roman(number: number) {
  let result = '';
  for (const [value, letters] of [[1000,'m'],[900,'cm'],[500,'d'],[400,'cd'],[100,'c'],[90,'xc'],[50,'l'],[40,'xl'],[10,'x'],[9,'ix'],[5,'v'],[4,'iv'],[1,'i']] as const) {
    while (number >= value) { result += letters; number -= value; }
  }
  return result;
}

function plain(tokens: Token[]): string {
  return tokens.map(token => 'tokens' in token && token.tokens ? plain(token.tokens) : 'text' in token ? token.text : '').join('');
}

function arrival(title: string, html: string) {
  const opening = /^\s*(<h1\b[^>]*>[\s\S]*?<\/h1>)\s*(<p>[\s\S]*?<\/p>)?/.exec(html);
  if (!opening) throw new Error(`${title}: a reading must open with its title`);
  const [whole, titleHtml, introHtml = ''] = opening;
  return { titleHtml, introHtml, restHtml: html.slice(whole.length) };
}

interface Rendered {
  route: RouteEntry;
  title: string;
  description: string;
  readingKind: string | null;
  sections: SectionHeading[];
  html: string;
}

function gloss(page: Rendered) {
  return page.description.split(/(?<=\.)\s/)[0].replace(/^Use when /, 'When ');
}

function describe(page: Rendered, essay: string) {
  if (page.route.role === 'story') return `${essay} An essay written to a coding agent, in a reading edition with the stances and workflows it links.`;
  if (page.route.role === 'editorial') return page.route.sourcePath === tryingSource
    ? 'Why does one edit trigger three calculations? Set up the wycats plugin and try a first investigation with your coding agent using Recon.'
    : 'How the reading edition of Building together writes the guides, notes, and navigation it adds around the canonical texts.';
  const label = page.readingKind;
  return `${gloss(page) || essay} ${label ? `A ${label}` : 'A reading'} from the wycats plugin, read alongside Building together.`;
}

function githubBlobUrl(target: string, fragment: string) {
  return repositoryUrl + '/blob/main/' + target.split('/').map(encodeURIComponent).join('/') + fragment;
}

interface LocalDocumentLink {
  rel: string;
  target: string;
  hash: string | undefined;
  fragment: string;
}

function resolveLocalDocumentLink(sourcePath: string, href: string, repoDir: string): LocalDocumentLink | null {
  if (/^(?:[a-z]+:|#|\/\/)/i.test(href)) return null;
  const [rel, hash] = href.split('#');
  const target = path.posix.join(path.posix.dirname(sourcePath), decodeURIComponent(rel));
  if (!target.endsWith('.md')) return null;
  if (target.startsWith('../') || target.includes('\\') || !fs.existsSync(path.join(repoDir, target))) {
    throw new Error(`${sourcePath}: missing or invalid document ${rel}`);
  }
  return { rel, target, hash, fragment: hash ? '#' + hash : '' };
}

/** Pass 1: discover every reading reachable from the essay, then add the fixed
 * editorial routes so rendering always runs against a frozen RouteManifest. */
function discoverEdition(repoDir: string, read: (source: string) => string): RouteManifest {
  const manifest = createManifest();
  const parser = new Marked();
  // Walk story and discovered readings in encounter order; non-reading repo
  // links (agents, docs, rules) are validated here but stay outside the book.
  for (let i = 0; i < manifest.routes.length; i++) {
    const { sourcePath } = manifest.routes[i];
    const { content } = matter(read(sourcePath));
    parser.walkTokens(parser.lexer(content), token => {
      if (token.type !== 'link') return;
      const resolved = resolveLocalDocumentLink(sourcePath, token.href, repoDir);
      if (!resolved) return;
      if (isReadingSource(resolved.target) && !manifest.bySource.has(resolved.target)) {
        addReading(manifest, resolved.target);
      }
    });
  }
  addEditorial(manifest);
  return manifest;
}

interface RenderCollector {
  passages: Record<string, PassageMeta>;
  prose: Map<string, { section: string; text: string; links: { href: string; text: string }[] }>;
  citations: Map<string, string[]>;
  referrers: Map<string, Set<string>>;
  annotated: string[];
  cite: (url: string, id: string) => void;
}

/** Pass 2: render one route purely against the frozen RouteManifest. */
function renderRoute(
  route: RouteEntry,
  manifest: RouteManifest,
  repoDir: string,
  read: (source: string) => string,
  collector: RenderCollector,
): Rendered {
  const { sourcePath, role, publicUrl } = route;
  const { content, data } = matter(read(sourcePath));
  const title = content.match(/^# (.+)$/m)?.[1] || path.posix.basename(sourcePath);
  const sections: SectionHeading[] = [];
  const targets = new Map<Token, RouteEntry>();
  const credits = new Map<Token, string>();
  const marked = new Marked({
    walkTokens(token) {
      if (token.type !== 'link') return;
      const resolved = resolveLocalDocumentLink(sourcePath, token.href, repoDir);
      if (!resolved) return;
      const { rel, target, hash, fragment } = resolved;
      if (sourcePath === tryingSource) credits.set(token, target);

      const destination = sourcePath === styleSource ? undefined : manifest.bySource.get(target);
      if (!destination) {
        if (sourcePath === tryingSource && hash && !headingIds(read(target)).has(hash)) {
          throw new Error(`Trying the plugin: ${rel} has no section #${hash}`);
        }
        token.href = githubBlobUrl(target, fragment);
        if (role !== 'editorial' && token.title?.startsWith('composition:')) token.title = null;
        return;
      }

      token.href = destination.publicUrl + fragment;
      if (destination.role === 'reading') targets.set(token, destination);
      if (role === 'reading' && target !== sourcePath) {
        const from = collector.referrers.get(destination.publicUrl) ?? new Set<string>();
        collector.referrers.set(destination.publicUrl, from.add(publicUrl));
      }
      if (role !== 'editorial' && token.title?.startsWith('composition:')) token.title = destination.slug;
    },
    renderer: {
      blockquote(token) {
        if (sourcePath === tryingSource) {
          let credit: string | undefined;
          marked.walkTokens(token.tokens, item => { credit ??= credits.get(item); });
          checkQuotation(token.text, credit, read);
        }
        return `<blockquote>${this.parser.parse(token.tokens)}</blockquote>`;
      },
      code(token) {
        if (role === 'story' && token.lang === 'mermaid') return '<opening-cycle></opening-cycle>';
        const code = token.text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
        return `<pre><code>${code}</code></pre>`;
      },
      heading(token) {
        const id = headingId(token.text);
        const chapter = token.depth === 2 && role === 'story';
        if (token.depth === 2) sections.push({ id, title: token.text, number: roman(sections.length + 1) });
        const reprise = chapter && id === 'further-reading' ? '<return-cycle></return-cycle>' : '';
        const number = chapter ? ` data-section-number="${roman(sections.length)}"` : '';
        return `${reprise}<h${token.depth} id="${id}"${number} tabindex="-1">${this.parser.parseInline(token.tokens)}</h${token.depth}>`;
      },
      paragraph(token: Tokens.Paragraph) {
        if (role !== 'story') return `<p>${this.parser.parseInline(token.tokens)}</p>`;
        const chapter = sections.at(-1);
        const text = spaced(plain(token.tokens));
        const isNote = chapter?.id === annotation.section && text.includes(annotation.quote);
        const id = isNote ? annotation.id : 'passage-' + (collector.prose.size + 1);
        const words = text.trim().split(' ');
        const excerpt = words.slice(0, 8).join(' ') + (words.length > 8 ? '…' : '');
        collector.passages[id] = { excerpt, chapter: chapter?.number ?? '', section: chapter?.title ?? '' };
        const links: { href: string; text: string }[] = [];
        marked.walkTokens(token.tokens, item => {
          const destination = targets.get(item);
          if (item.type !== 'link' || !destination) return;
          const href = destination.publicUrl;
          links.push({ href, text: plain(item.tokens ?? []) });
          collector.cite(href, id);
          item.href = href + '?from=' + id + item.href.slice(href.length);
        });
        collector.prose.set(id, { section: chapter?.id ?? '', text, links });
        const html = this.parser.parseInline(token.tokens);
        if (!isNote) return `<p id="${id}" tabindex="-1">${html}</p>`;
        collector.annotated.push(html);
        return '<marginal-note></marginal-note>';
      },
    },
  });
  const html = marked.parse(content, { async: false });
  const kind: unknown = data.metadata?.['wycats.kind'];
  const readingKind = sourcePath === tryingSource ? 'edition note' : sourcePath === styleSource ? 'editorial guide'
    : kind === 'stance' || kind === 'workflow' ? kinds[kind].label : null;
  return { route, title, sections, html, readingKind, description: data.description ?? '' };
}

/** Pass 3: assemble entrances, cross-references, index groups, and final pages. */
function assembleEdition(manifest: RouteManifest, rendered: Rendered[], collector: RenderCollector): CompiledEdition {
  const { passages, prose, citations, referrers, annotated, cite } = collector;
  if (annotated.length !== 1) throw new Error(`Expected one annotation passage in ${annotation.section}, found ${annotated.length}`);
  const bySource = new Map(rendered.map(page => [page.route.sourcePath, page]));
  const byUrl = new Map(rendered.map(page => [page.route.publicUrl, page]));
  function sourcePage(key: string) {
    const page = bySource.get(key);
    if (page?.route.role !== 'reading') throw new Error(`Reading-edition navigation points to an unread source: ${key}`);
    return { title: page.title, publicUrl: page.route.publicUrl };
  }
  const url = (source: string) => sourcePage(source).publicUrl;
  const note = marginalNote(annotated[0], url);
  cite(url(annotation.stance), annotation.id);
  const placeName = (id: string) => passages[id].section || 'The opening';
  const story = {
    find: (section: string, text: string) => [...prose].filter(([, p]) => p.section === section && p.text.includes(text)).map(([id]) => id),
    links: (id: string) => prose.get(id)?.links ?? [],
    placeName,
  };
  const entrances: QuestionEntrance[] = questions.map(question => {
    const guide = resolveGuide(question, { story, sourcePage });
    const { id, short, situation, plate } = question;
    return { id, question: question.question, short, situation, plate, passage: guide.passage, guide };
  });
  const entrancesFor = new Map(rendered.map(({ route }) => [route.publicUrl,
    entrances.filter(q => q.guide.readings.some(r => r.publicUrl === route.publicUrl))]));
  for (const q of entrances) {
    for (const reading of q.guide.readings) {
      reading.alsoIn = (entrancesFor.get(reading.publicUrl) ?? []).filter(other => other !== q)
        .map(other => ({ target: 'question-' + other.id, text: other.short }));
    }
  }

  function indexEntry(page: Rendered): IndexEntry {
    const { publicUrl } = page.route;
    const cited = new Set(citations.get(publicUrl));
    // The annotation citation was added last, but belongs in story order.
    const chapters = new Map<string, string>();
    for (const [id, { chapter }] of Object.entries(passages)) {
      if (cited.has(id) && !chapters.has(chapter)) chapters.set(chapter, id);
    }
    const locators = [...chapters].map(([chapter, id]) => {
      const place = chapter ? chapter + ', ' + placeName(id).toLowerCase() : 'the opening';
      return { label: chapter || 'opening', href: resumeHref(id), ariaLabel: placeName(id), title: 'Read it in ' + place };
    });
    const see = locators.length ? [] : [...(referrers.get(publicUrl) ?? [])].slice(0, 2)
      .map(href => ({ href, label: byUrl.get(href)!.title }));
    return { title: page.title, publicUrl, gloss: gloss(page), locators, see };
  }
  const indexGroups: IndexGroup[] = [];
  for (const { label, group, about } of [...Object.values(kinds), { label: null, group: 'other readings', about: '' }]) {
    const entries = rendered.filter(p => p.route.role === 'reading' && p.readingKind === label)
      .sort((a, b) => a.title.localeCompare(b.title, 'en')).map(indexEntry);
    if (entries.length) indexGroups.push({ id: 'index-' + group.replaceAll(' ', '-'), heading: group, about, entries });
  }
  const pages = rendered.map((page): CompiledPage => {
    const { route, title, sections, description, readingKind, html } = page;
    const { role, publicUrl } = route;
    const besideQuestions = (entrancesFor.get(publicUrl) ?? []).map(({ id, question, guide }) => ({
      id, question, role: guide.readings.find(r => r.publicUrl === publicUrl)!.role,
    }));
    const bodyClasses = role === 'story' ? ['story-reading'] : ['reference-reading'];
    if (role === 'editorial') bodyClasses.push('editorial-reading');
    const pageMeta = buildPageMeta(route, title, describe(page, rendered[0].description));
    const common = { route, title, sections, description, readingKind, pageMeta, besideQuestions, bodyClasses };
    return role === 'story' ? { ...common, role, blocks: composeIllustrations(html, note) }
      : { ...common, role, ...arrival(title, html) };
  });
  return { manifest, pages, passages, returnAnchor: annotation.id, citations, referrers, entrances, entrancesFor, indexGroups };
}

export function compileBook({ repoDir = path.resolve(import.meta.dirname, '../..') }: { repoDir?: string } = {}): CompiledEdition {
  const read = (source: string) => fs.readFileSync(path.join(repoDir, source), 'utf8');
  const manifest = discoverEdition(repoDir, read);
  const citations = new Map<string, string[]>();
  const collector: RenderCollector = {
    passages: {},
    prose: new Map(),
    citations,
    referrers: new Map(),
    annotated: [],
    cite(url, id) {
      const ids = citations.get(url) ?? [];
      ids.push(id);
      citations.set(url, ids);
    },
  };
  const rendered = manifest.routes.map(route => renderRoute(route, manifest, repoDir, read, collector));
  return assembleEdition(manifest, rendered, collector);
}
