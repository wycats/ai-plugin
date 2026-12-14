import { error } from '@sveltejs/kit';
import { resolve } from 'node:path';
import { compileBook } from '../../../compiler/compile.ts';
import { addressedReading, colophon, footLinks, questionsIntroduction } from '../../../compiler/edition.ts';

let edition: ReturnType<typeof compileBook>;

export function getEdition() {
  // Bundling moves the compiler away from its source directory.
  return edition ??= compileBook({ repoDir: resolve('..') });
}

export function getPageData(publicUrl: string) {
  const reading = getEdition().pages.find(page => page.route.publicUrl === publicUrl);
  if (!reading) error(404, 'Reading not found');
  return { reading };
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
