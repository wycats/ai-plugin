import fs from 'node:fs';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { checkSite } from '../../compiler/check.ts';
import { compileBook } from '../../compiler/compile.ts';
import { vercelConfig } from '../../compiler/deployment.ts';
import { publishSite } from '../../compiler/publish.ts';
import compat from '../fixtures/legacy-redirects.json' with { type: 'json' };

const output = path.resolve(import.meta.dirname, '../../../out');
const book = compileBook();
const config = vercelConfig(book.manifest);
const temporary: string[] = [];

function directory() {
  fs.mkdirSync(output, { recursive: true });
  const dir = fs.mkdtempSync(path.join(output, 'compiler-test-'));
  temporary.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temporary.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function write(root: string, file: string, content = 'keep') {
  const destination = path.join(root, file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, content);
}

test('the deployment preserves every published legacy redirect and rewrites non-root routes', () => {
  expect(config).toMatchObject({
    framework: null, buildCommand: null, installCommand: null, outputDirectory: '.',
    cleanUrls: false, trailingSlash: false,
  });
  for (const { legacyFile, publicUrl } of compat.redirects) {
    expect(config.redirects).toContainEqual({ source: '/' + legacyFile, destination: publicUrl, permanent: true });
  }
  expect(config.redirects).toContainEqual({
    source: '/readings/:slug.html', destination: '/readings/:slug', permanent: true,
  });
  expect(config.rewrites).toEqual(
    book.manifest.routes.filter(r => r.role !== 'story').map(r => ({
      source: r.publicUrl, destination: '/' + r.physicalFile,
    }))
  );
});

test('publishing replaces owned output, drops deleted assets, and leaves neighboring work alone', () => {
  const root = directory();
  const stagingDir = path.join(root, 'build');
  const assetsDir = path.join(root, 'assets');
  const outDir = path.join(root, 'published');
  const options = { stagingDir, outDir, assetsDir, vercelConfig: config };
  const keep = ['type-study/keep.txt', 'unrelated/index.html', 'personal.js', 'other.css'];
  const remove = ['reference-1.html', 'reading.js', 'contents.css', 'readings/old.html', '_app/old.js', 'assets/old.svg'];
  const staged = ['index.html', 'trying.html', 'readings/recon.html', '_app/app.js',
    '__data.json', 'trying/__data.json', 'style/__data.json', 'colophon/__data.json', 'readings/recon/__data.json'];
  for (const file of [...keep, ...remove]) write(outDir, file);
  for (const file of staged) write(stagingDir, file);
  write(stagingDir, 'assets/stale-staged.png');
  write(assetsDir, 'README.md');
  write(assetsDir, 'images/paper.png');
  expect(() => publishSite({ ...options, outDir: output })).toThrow(/inside/);
  expect(() => publishSite({ ...options, outDir: path.resolve(output, '../outside') })).toThrow(/inside/);
  publishSite(options);
  publishSite(options);
  for (const file of [...keep, ...staged, 'assets/images/paper.png']) {
    expect(fs.readFileSync(path.join(outDir, file), 'utf8')).toBe('keep');
  }
  for (const file of [...remove, 'assets/README.md', 'assets/stale-staged.png']) {
    expect(fs.existsSync(path.join(outDir, file))).toBe(false);
  }
  expect(JSON.parse(fs.readFileSync(path.join(outDir, 'vercel.json'), 'utf8'))).toEqual(config);
});

function synthetic() {
  const dir = directory();
  write(dir, 'vercel.json', JSON.stringify(config));
  write(dir, 'index.html', '<link rel="canonical" href="https://ai.wycats.dev/"><link rel="stylesheet" href="/_app/site.css"><a href="/trying/">Try</a>');
  write(dir, 'trying.html', '<a href="/readings/recon?from=p#an%20idea">Read</a>');
  write(dir, 'readings/recon.html', '<h1 id="an idea">An idea</h1><a href="../">Home</a><img src="../assets/book.svg">');
  write(dir, '_app/site.css', 'body{background:url("/assets/book.svg")}');
  write(dir, 'assets/book.svg');
  write(dir, 'type-study/ignore.html', '<a href="/missing">Skip</a>');
  return dir;
}

test('resolves relative links, clean paths, CSS urls, and decoded fragments under nested routes', async () => {
  expect(await checkSite(synthetic())).toEqual({ pages: 3, links: 7 });
});

test.each([
  ['<a href="/lost">', /Missing file lost/],
  ['<a href="/readings/recon#missing">', /Missing anchor/],
  ['<a href="/trying.html?from=x">', /Internal .html/],
  ['<link rel="canonical" href="https://example.org/index.html">', /invalid canonical/],
  ['<meta property="og:url" content="https://ai.wycats.dev/style.html">', /og:url/],
  ['<a href="file:///private/note.md">', /Unsupported URL scheme file/],
  ['<a href="javascript:void(0)">', /Unsupported URL scheme/],
  ['<img src="http://localhost:3000/image.png">', /Local-machine/],
  ['<a href="/%2e%2e/private">', /escapes/],
  ['<img src="/assets/missing.png">', /Missing file assets\/missing.png/],
  ['<img src="/assets/book.svg" data-art="/assets/missing-pair">', /Missing file assets\/missing-pair-dark.png/],
] as const)('rejects %s even in a nested page', async (html, error) => {
  const dir = synthetic();
  write(dir, 'readings/recon.html', '<h1 id="an idea">An idea</h1>' + html);
  await expect(checkSite(dir)).rejects.toThrow(error);
});

test('rejects missing assets referenced from compiled CSS', async () => {
  const dir = synthetic();
  write(dir, '_app/site.css', '@font-face{src:url("/assets/fonts/missing.woff2")}');
  await expect(checkSite(dir)).rejects.toThrow(/Missing file assets\/fonts\/missing\.woff2/);
});
