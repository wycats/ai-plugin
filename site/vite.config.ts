import { cpSync, rmSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

// Kit uses files.assets as Vite's publicDir. Keep the /assets prefix and
// rebuild the staging mirror fresh so deleted or renamed assets never linger.
const root = import.meta.dirname;
const assets = resolve(root, '.svelte-kit/edition-static');
rmSync(assets, { recursive: true, force: true });
cpSync(resolve(root, 'assets'), resolve(assets, 'assets'), {
  recursive: true,
  filter: file => basename(file) !== 'README.md',
});

export default defineConfig({
  plugins: [sveltekit({
    adapter: adapter({ pages: 'build', assets: 'build', strict: true }),
    files: { assets },
    paths: { relative: false },
  })],
});
