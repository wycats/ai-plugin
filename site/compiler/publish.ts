import fs from 'node:fs';
import path from 'node:path';
import { compileBook } from './compile.ts';
import { vercelConfig } from './deployment.ts';
import type { VercelConfig } from './types.ts';

const site = path.resolve(import.meta.dirname, '..');
const outputRoot = path.resolve(site, '../out');
const ownedDirectories = new Set(['assets', 'readings', '_app']);
const ownedFiles = new Set([
  '__data.json',
  'vercel.json', 'reading.css', 'contents.css', 'marginalia.css', 'theme.js',
  'artwork.js', 'reading.js', 'contents.js', 'marginalia.js', 'origin.js', 'guide.js',
]);

function validateOutput(outDir: string) {
  if (!outDir.startsWith(outputRoot + path.sep)) throw new Error('Site output must be inside the repo out directory');
  // A junction in an otherwise valid path could redirect the cleanup outside out/.
  for (let dir = outDir; ; dir = path.dirname(dir)) {
    if (fs.lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('Linked output directory: ' + dir);
    if (dir === outputRoot) break;
  }
}

interface PublishOptions {
  stagingDir: string;
  outDir: string;
  assetsDir: string;
  vercelConfig: VercelConfig;
}

export function publishSite(options: PublishOptions) {
  const { stagingDir, assetsDir, vercelConfig } = options;
  const outDir = path.resolve(options.outDir);
  validateOutput(outDir);
  for (const source of [stagingDir, assetsDir]) {
    const dir = fs.realpathSync(source);
    if (dir === outDir || dir.startsWith(outDir + path.sep) || outDir.startsWith(dir + path.sep)) {
      throw new Error('Publication inputs must be separate from site output');
    }
  }
  if (!fs.statSync(path.join(stagingDir, 'index.html')).isFile() || !fs.statSync(assetsDir).isDirectory()) {
    throw new Error('Expected staged index.html and assets directory');
  }
  const staged = fs.readdirSync(stagingDir, { withFileTypes: true })
    .filter(entry => entry.name !== 'vercel.json' && entry.name !== 'type-study');
  const incoming = new Set(['assets', 'vercel.json', ...staged.map(entry => entry.name)]);
  fs.mkdirSync(outDir, { recursive: true });
  // Kit places page data alongside the flat HTML, under /trying and /style.
  // Claim those directories only when they contain just Kit's payload.
  function pageData(entry: fs.Dirent) {
    if (entry.name !== 'trying' && entry.name !== 'style') return false;
    const files = fs.readdirSync(path.join(outDir, entry.name), { withFileTypes: true });
    return files.length === 1 && files[0].isFile() && files[0].name === '__data.json';
  }
  const owned = (entry: fs.Dirent) => entry.isDirectory() ? ownedDirectories.has(entry.name) || pageData(entry)
    : entry.isFile() && (entry.name.endsWith('.html') || ownedFiles.has(entry.name));
  const existing = fs.readdirSync(outDir, { withFileTypes: true });
  for (const entry of existing) {
    if (!owned(entry) && incoming.has(entry.name)) {
      throw new Error('Refusing to overwrite unowned output: ' + entry.name);
    }
  }
  for (const entry of existing.filter(owned)) {
    fs.rmSync(path.join(outDir, entry.name), { recursive: entry.isDirectory() });
  }
  for (const { name } of staged) {
    fs.cpSync(path.join(stagingDir, name), path.join(outDir, name), {
      recursive: true, force: false, errorOnExist: true,
      filter: file => name !== 'assets' || path.basename(file) !== 'README.md',
    });
  }
  fs.cpSync(assetsDir, path.join(outDir, 'assets'), {
    recursive: true, filter: file => path.basename(file) !== 'README.md',
  });
  fs.writeFileSync(path.join(outDir, 'vercel.json'), JSON.stringify(vercelConfig, null, 2) + '\n');
}

if (import.meta.main) {
  publishSite({
    stagingDir: path.join(site, 'build'),
    outDir: path.join(outputRoot, 'reading-site'),
    assetsDir: path.join(site, 'assets'),
    vercelConfig: vercelConfig(compileBook().manifest),
  });
}
