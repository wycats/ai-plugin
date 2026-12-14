import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import type { VercelConfig } from '../../compiler/types.ts';

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

type Rule = { source: string; destination: string };

function destination(pathname: string, rules: Rule[]) {
  for (const { source, destination } of rules) {
    if (source === pathname) return destination;
    if (!source.includes(':slug')) continue;
    const [before, after] = source.split(':slug');
    if (!pathname.startsWith(before) || !pathname.endsWith(after)) continue;
    const slug = pathname.slice(before.length, pathname.length - after.length);
    if (slug && !slug.includes('/')) return destination.replace(':slug', () => slug);
  }
}

interface Options { dir: string; host?: string; port?: number }

export async function startStaticServer({ dir, host = '127.0.0.1', port = 0 }: Options) {
  const root = await realpath(dir);
  const config: VercelConfig = JSON.parse(await readFile(path.join(root, 'vercel.json'), 'utf8'));
  const server = createServer(async (req, res) => {
    const missing = () => res.writeHead(404).end('Not found');
    try {
      const { pathname, search } = new URL(req.url ?? '/', 'http://localhost');
      if (pathname.startsWith('//')) return missing();
      const redirect = !config.trailingSlash && pathname !== '/' && pathname.endsWith('/')
        ? pathname.slice(0, -1) : destination(pathname, config.redirects);
      if (redirect) {
        res.writeHead(308, { Location: redirect + search }).end();
        return;
      }
      const target = destination(pathname, config.rewrites) ?? (pathname === '/' ? '/index.html' : pathname);
      const file = path.resolve(root, decodeURIComponent(target.slice(1)));
      if (!file.startsWith(root + path.sep)) return missing();
      const actual = await realpath(file);
      if (!actual.startsWith(root + path.sep) || !(await stat(actual)).isFile()) return missing();
      const data = await readFile(actual);
      res.writeHead(200, {
        'Content-Type': types[path.extname(actual)] ?? 'application/octet-stream',
        'Content-Length': data.length,
      }).end(data);
    } catch {
      missing();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  return server;
}

if (import.meta.main) {
  await startStaticServer({
    dir: path.resolve(import.meta.dirname, '../../../out/reading-site'),
    port: 4179,
  });
}
