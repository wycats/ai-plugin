import type { PageMetadata, RouteEntry } from './types.ts';
import { returnAddress } from '../src/lib/origin.ts';

export const publicUrl = 'https://ai.wycats.dev/';
export const repositoryUrl = 'https://github.com/wycats/ai-plugin';

// Where the plugin's text is addressed. The essay's own pronouns stay as
// written; this says who they refer to (see STYLE.md, "Name the people").
const addressed = 'This essay is written to a coding agent working with you. It is part of the wycats plugin. “We” means you and the agent.';
const linked = 'Follow the underlined phrases to explore the stances and workflows behind the advice.';
const statement = 'This edition presents the essay alongside the stances and workflows it links. All of them are written to a coding agent, as the text of the wycats plugin.';

const trying = { label: 'Trying the plugin', href: '/trying' };
const questions = { label: 'Questions to begin from', part: 'contents-questions' };
export const editionNote = { label: 'About this edition', addressed, linked, questions, trying };
export const colophon = (description: string) => ({ description, statement, trying });
export const footLinks = (story: boolean) => ({
  statement: story ? statement : '',
  doors: [questions, { label: 'Index of readings', part: 'contents-index' }],
  links: [
    trying,
    { label: 'Install the plugin', href: repositoryUrl + '#setup' },
    { label: 'Source and documentation', href: repositoryUrl },
    { label: 'Style of this edition', href: '/style' },
  ],
});

export const questionsIntroduction = 'Each question begins from a situation in the essay. Open one to see how someone might work through it, with a note on each reading that helps along the way.';

// A direct arrival on a reading learns whom the text addresses and what kind
// of reading it is. An arrival from the essay has met both already, so the
// script replaces this with the return.
export const kinds = {
  stance: { label: 'stance', group: 'stances', about: 'Stances shape the judgment a task needs.' },
  workflow: { label: 'workflow', group: 'workflows', about: 'Workflows guide tasks such as investigating a codebase or developing an RFC.' },
};

export const addressedReading = (kind: string | null) => {
  const about = kind === 'stance' || kind === 'workflow' ? kinds[kind].about : '';
  return 'Both are written to a coding agent.' + (about ? ' ' + about : '');
};

export const resumeHref = (id: string) => returnAddress(id);

export function buildPageMeta(route: RouteEntry, title: string, description: string): PageMetadata {
  const canonical = new URL(route.publicUrl, publicUrl).href;
  const image = `${publicUrl}assets/illustrations/diagram-recomposed-light.png`;
  const alt = 'Our understanding of what we are building guides what we notice and pursue. What we encounter can revise that understanding.';
  return {
    titleTag: title + (route.role === 'story' ? '' : ' · Building together'),
    description, canonical,
    og: { type: 'article', siteName: 'Building together', title, description, url: canonical,
      image, width: 1536, height: 1024, alt },
    twitterCard: 'summary_large_image',
  };
}
