import { error } from '@sveltejs/kit';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { compileBook } from '../../../compiler/compile.ts';
import { addressedReading, colophon, footLinks, questionsIntroduction } from '../../../compiler/edition.ts';
import type { CompiledPage, StoryBlock } from '../../../compiler/types.ts';

let edition: ReturnType<typeof compileBook>;

function findRepoDir() {
  for (const start of [process.cwd(), import.meta.dirname]) {
    for (let dir = resolve(start); ; dir = dirname(dir)) {
      if (existsSync(resolve(dir, 'instructions/building-together.instructions.md'))) return dir;
      if (dirname(dir) === dir) break;
    }
  }
  return resolve('..');
}

export function getEdition() {
  return edition ??= compileBook({ repoDir: findRepoDir() });
}

export type PublicNote = Omit<Extract<StoryBlock, { type: 'annotation' }>['note'], 'stance'>;

type PublicBlock = Exclude<StoryBlock, { type: 'annotation' }>
  | { type: 'annotation'; note: PublicNote };

export type PublicPage = Omit<CompiledPage, 'route' | 'blocks'> & {
  route: Pick<CompiledPage['route'], 'role' | 'slug' | 'publicUrl'>;
} & (
  | { role: 'story'; blocks: PublicBlock[] }
  | { role: 'reading' | 'editorial'; titleHtml: string; introHtml: string; restHtml: string }
);

function toPublicPage(page: CompiledPage): PublicPage {
  const route = { role: page.route.role, slug: page.route.slug, publicUrl: page.route.publicUrl };
  if (page.role === 'story') {
    const blocks: PublicBlock[] = page.blocks.map(block => {
      if (block.type !== 'annotation') return block;
      const { stance: _omitted, ...note } = block.note;
      return { type: 'annotation', note };
    });
    return { ...page, route, blocks };
  }
  return { ...page, route };
}

export function getPageData(publicUrl: string) {
  const reading = getEdition().pages.find(page => page.route.publicUrl === publicUrl);
  if (!reading) error(404, 'Reading not found');
  return { reading: toPublicPage(reading) };
}

export function getLayoutData(publicUrl: string) {
  const { pages, entrances, indexGroups, passages, returnAnchor, manifest } = getEdition();
  const [story] = pages;
  const { reading } = getPageData(publicUrl);
  const { role, title, sections, besideQuestions, readingKind, bodyClasses } = reading;
  return {
    storyTitle: story.title, storySections: story.sections, storyDescription: story.description,
    entrances, indexGroups, passages, returnAnchor, carryableUrls: [...manifest.carryable],
    tryingUrl: '/trying', styleUrl: '/style',
    current: { publicUrl, role, title, sections, bodyClasses, openQuestion: besideQuestions[0]?.id },
    editionCopy: {
      colophon: colophon(story.description), questionsIntroduction,
      addressed: role === 'reading' ? addressedReading(readingKind) : '',
      footer: footLinks(role === 'story'),
    },
  };
}

export type Navigation = ReturnType<typeof getLayoutData>;
