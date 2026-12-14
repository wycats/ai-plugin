import { cpSync } from 'node:fs';
import { basename } from 'node:path';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

// Kit uses files.assets as Vite's publicDir. Keep the /assets prefix and
// let the prerender crawler see exactly the files the publisher serves.
const assets = '.svelte-kit/edition-static';
cpSync('assets', assets + '/assets', {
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
