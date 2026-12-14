import type { MarginalNoteData } from './types.ts';

// Editorial attachment to canonical prose. A changed or ambiguous quote fails
// the build so that the annotation can be reconsidered alongside the passage.
export const annotation = {
  id: 'result-understanding',
  section: 'working-through-a-change',
  quote: 'change what is worth doing next.',
  stance: 'skills/stances/interpretive-synthesis/SKILL.md',
  title: 'Interpretive Synthesis',
  explanation: 'The result can change our understanding of the work, including what now seems possible.',
};

// Measurements belong to this illustrated I. The browser maps its attachment
// into the page after the live title and paragraph have wrapped.
export const initial = {
  width: 1350, height: 1165,
  attachment: { x: 0.07, y: 0.85 },
  arrivalHandle: 30,
  margin: { width: 155, left: -115, top: -64 },
  compact: { width: 145, left: -40, top: -54, titleInset: 74, fadeStart: 18, fadeEnd: 38 },
};

export function markPhrase(html: string, quote: string, id: string) {
  const pattern = quote.split(/\s+/).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  const matches = [...html.matchAll(new RegExp(pattern, 'g'))];
  if (matches.length !== 1) throw new Error(`Annotation ${id}: expected one occurrence of its phrase, found ${matches.length}`);
  const [match] = matches;
  return {
    beforeHtml: html.slice(0, match.index),
    anchorHtml: match[0],
    afterHtml: html.slice(match.index + match[0].length),
  };
}

export function marginalNote(html: string, url: (source: string) => string): MarginalNoteData {
  const { id, quote, stance } = annotation;
  const link = (source: string) => `${url(source)}?from=${id}&note=${id}`;
  return {
    ...annotation, initial, ...markPhrase(html, quote, id), stanceHref: link(stance),
    relationship: {
      evaluating: link('skills/stances/hypothesis-evaluating/SKILL.md'),
      forming: link('skills/stances/hypothesis-forming/SKILL.md'),
    },
  };
}
