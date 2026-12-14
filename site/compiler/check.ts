import fs from 'node:fs/promises';
import path from 'node:path';
import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { publicUrl } from './edition.ts';
import type { VercelConfig } from './types.ts';

function references(html: string) {
  const ids = new Set<string>();
  const links: string[] = [];
  const metadata: string[] = [];
  function visit(node: DefaultTreeAdapterMap['node']) {
    if ('attrs' in node) {
      const attrs = Object.fromEntries(node.attrs.map(a => [a.name, a.value]));
      if (attrs.id) ids.add(attrs.id);
      for (const key of ['href', 'src']) if (key in attrs) links.push(attrs[key]);
      for (const key of ['data-art', 'data-art-link']) {
        if (attrs[key]) links.push(attrs[key] + '-light.png', attrs[key] + '-dark.png');
      }
      if (node.tagName === 'link' && /\bcanonical\b/i.test(attrs.rel)) metadata.push(attrs.href);
      if (node.tagName === 'meta' && attrs.property === 'og:url') metadata.push(attrs.content);
      if ('content' in node) visit(node.content);
    }
    if ('childNodes' in node) node.childNodes.forEach(visit);
  }
  visit(parse(html, { scriptingEnabled: false }));
  return { ids, links, metadata };
}

// URL resolution discards traversal above the root. Check the original segments first.
function checkPath(href: string, base: URL) {
  const raw = decodeURIComponent(href.trim().split(/[?#]/)[0].replace(/^(?:https?:)?\/\/[^/]*/i, ''));
  if (/\\|^\/?[a-z]:\/|^\/(?:Users|home|private|tmp)\//i.test(raw)) throw new Error('Local-machine path');
  let depth = raw.startsWith('/') ? 0 : base.pathname.split('/').length - 2;
  for (const part of raw.split('/')) {
    if (part === '..') {
      if (--depth < 0) throw new Error('Destination escapes the site');
    } else if (part && part !== '.') depth++;
  }
}

export async function checkSite(directory: string, { origin = publicUrl }: { origin?: string } = {}) {
  const root = await fs.realpath(directory);
  const config: Pick<VercelConfig, 'rewrites'> & { trailingSlash: boolean } =
    JSON.parse(await fs.readFile(path.join(root, 'vercel.json'), 'utf8'));
  const rewrites = new Map(config.rewrites.map(rule => [rule.source, rule.destination]));
  const sources = new Map(config.rewrites.map(rule => [rule.destination, rule.source]));
  const pages = new Map<string, ReturnType<typeof references>>();
  const styles = new Map<string, string[]>();
  async function discover(dir: string) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory() && entry.name !== 'type-study') await discover(file);
      if (entry.isFile() && entry.name.endsWith('.html')) {
        const key = '/' + path.relative(root, file).split(path.sep).join('/');
        pages.set(key, references(await fs.readFile(file, 'utf8')));
      }
      if (entry.isFile() && entry.name.endsWith('.css')) {
        const key = '/' + path.relative(root, file).split(path.sep).join('/');
        const css = await fs.readFile(file, 'utf8');
        const urls = [...css.matchAll(/url\(\s*(?:"([^"]+)"|'([^']+)'|([^)\s]+))\s*\)/g)]
          .map(m => m[1] ?? m[2] ?? m[3])
          .filter(u => !/^(?:data:|#)/i.test(u));
        styles.set(key, urls);
      }
    }
  }
  await discover(root);
  if (!pages.has('/index.html')) throw new Error('Reading site is missing index.html');

  const checked = new Set<string>();
  async function destination(base: URL, href: string) {
    const url = new URL(href, base);
    if (url.protocol === 'mailto:') return;
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Unsupported URL scheme ' + url.protocol);
    if (/^(?:localhost\.?$|127\.|0\.0\.0\.0$|\[::1\]$)/i.test(url.hostname) || href.includes('\\')) {
      throw new Error('Local-machine URL');
    }
    if (url.origin !== base.origin) return;
    checkPath(href, base);
    const pathname = decodeURIComponent(url.pathname);
    if (/\.html(?:\/|$)/i.test(pathname)) throw new Error('Internal .html link');
    const clean = pathname.replace(/\/+$/, '') || '/';
    const route = config.trailingSlash && clean !== '/' && !path.posix.extname(clean) ? clean + '/' : clean;
    const target = rewrites.get(route) ?? rewrites.get(clean) ?? (route.endsWith('/') ? route + 'index.html' : route);
    if (!checked.has(target)) {
      const file = path.resolve(root, target.slice(1));
      if (!file.startsWith(root + path.sep)) throw new Error('Destination escapes the site');
      const actual = await fs.realpath(file).catch(() => null);
      if (!actual || !(await fs.stat(actual)).isFile()) throw new Error('Missing file ' + target.slice(1));
      if (!actual.startsWith(root + path.sep)) throw new Error('Destination escapes the site');
      checked.add(target);
    }
    const page = pages.get(target);
    if (url.hash && page && !page.ids.has(decodeURIComponent(url.hash.slice(1)))) {
      throw new Error('Missing anchor ' + url.hash);
    }
  }

  const errors: string[] = [];
  let links = 0;
  for (const [file, page] of pages) {
    const base = new URL(sources.get(file) ?? file.replace(/\/index\.html$/, '/'), origin);
    for (const value of page.metadata) {
      if (!value || /\.html/i.test(value)) errors.push(`${file}: invalid canonical or og:url: ${value}`);
    }
    for (const href of page.links) {
      links++;
      try {
        await destination(base, href);
      } catch (error) {
        errors.push(`${file}: ${href}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  for (const [file, urls] of styles) {
    const base = new URL(file, origin);
    for (const href of urls) {
      links++;
      try {
        await destination(base, href);
      } catch (error) {
        errors.push(`${file}: ${href}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  if (errors.length) throw new Error('Broken reading-site links:\n' + errors.join('\n'));
  return { pages: pages.size, links };
}

if (import.meta.main) {
  const directory = process.argv[2] || path.resolve(import.meta.dirname, '../../out/reading-site');
  const result = await checkSite(directory);
  console.log(`Checked ${result.pages} pages and ${result.links} links.`);
}
