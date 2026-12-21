import type { RouteEntry, RouteManifest } from './types.ts';

export const storySource = 'instructions/building-together.instructions.md';
export const styleSource = 'site/STYLE.md';
export const tryingSource = 'site/TRYING.md';

// These numbers belong to the published sources, independent of discovery order.
const legacy = [
  ['stances/collaborative-grounding', 1],
  ['stances/interpretive-synthesis', 2],
  ['stances/vision-steering', 3],
  ['stances/joint-reading', 4],
  ['workflows/collaborative-rereading', 5],
  ['stances/socratic-elicitation', 6],
  ['stances/diagnostic-questioning', 7],
  ['workflows/recon', 8],
  ['stances/hypothesis-forming', 9],
  ['stances/observational-grounding', 10],
  ['workflows/per-cycle', 11],
  ['workflows/implementation-quality', 12],
  ['stances/reader-orientation', 13],
  ['stances/hypothesis-evaluating', 14],
  ['workflows/code-review', 15],
  ['workflows/architectural-distillation', 16],
  ['stances/gap-reading', 17],
  ['stances/public-design-reasoning', 18],
  ['stances/relational-continuity', 19],
  ['workflows/steer-by-vision', 20],
  ['stances/authorial-continuity', 21],
] as const;

const redirects = new Map<string, string>(legacy.map(([skill, number]) =>
  [`skills/${skill}/SKILL.md`, `/reference-${number}.html`]));

export function createManifest(): RouteManifest {
  const manifest: RouteManifest = {
    routes: [], bySource: new Map(), byUrl: new Map(), carryable: new Set(),
  };
  register(manifest, storySource, 'story', '');
  return manifest;
}

export function addEditorial(manifest: RouteManifest) {
  register(manifest, styleSource, 'editorial', 'style');
  register(manifest, tryingSource, 'editorial', 'trying');
}

const readingSourcePattern = /^skills\/(?:stances|workflows)\/([a-z0-9][a-z0-9-]*)\/SKILL\.md$/;

/** Only canonical stances and workflows become reading pages in the book.
 * Agents, operational rules, and repository docs stay external repository links. */
export function isReadingSource(sourcePath: string): boolean {
  return readingSourcePattern.test(sourcePath);
}

export function addReading(manifest: RouteManifest, sourcePath: string) {
  const match = readingSourcePattern.exec(sourcePath);
  if (!match) throw new Error(`Invalid reading source path for ${sourcePath}`);
  return register(manifest, sourcePath, 'reading', match[1]);
}

function register(manifest: RouteManifest, sourcePath: string, role: RouteEntry['role'], slug: string) {
  const known = manifest.bySource.get(sourcePath);
  if (known) return known;
  const publicUrl = role === 'reading' ? '/readings/' + slug : '/' + slug;
  const collision = manifest.byUrl.get(publicUrl);
  if (collision) throw new Error(`Slug collision at ${publicUrl}: ${collision.sourcePath} and ${sourcePath}`);
  const physicalFile = (publicUrl.slice(1) || 'index') + '.html';
  const redirect = role === 'reading' ? redirects.get(sourcePath) : '/' + physicalFile;
  const route = { sourcePath, role, slug, publicUrl, physicalFile, legacyRedirects: redirect ? [redirect] : [] };
  manifest.routes.push(route);
  manifest.bySource.set(sourcePath, route);
  manifest.byUrl.set(publicUrl, route);
  if (role !== 'story') manifest.carryable.add(publicUrl);
  return route;
}
