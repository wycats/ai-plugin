import { parseFragment, serializeOuter } from 'parse5';
import { editionNote } from './edition.ts';
import type { MarginalNoteData, StoryBlock } from './types.ts';

// Marked supplies the prose. Only whole top-level nodes can move into a spread.
export function composeIllustrations(html: string, note: MarginalNoteData): StoryBlock[] {
  const nodes = parseFragment(html).childNodes;
  const elements = nodes.filter(node => 'tagName' in node);
  const marker = (id: string) => elements.findIndex(node => node.tagName === id);
  const opening = marker('opening-cycle');
  const annotated = marker('marginal-note');
  const reprise = marker('return-cycle');
  const intro = elements.slice(1, opening);
  const reflection = elements[reprise - 1];
  if (elements[0]?.tagName !== 'h1' || opening < 2 || intro.some(node => node.tagName !== 'p')
      || annotated <= opening || reprise <= annotated + 1 || reflection?.tagName !== 'p') {
    throw new Error('Illustration layout needs introductory paragraphs, the annotation and a reflection before the reprise');
  }

  const blocks: StoryBlock[] = [];
  let start = 0;
  function insert(first: number, last: number, block: StoryBlock) {
    const html = nodes.slice(start, nodes.indexOf(elements[first])).map(node => serializeOuter(node)).join('');
    if (html.trim()) blocks.push({ type: 'prose', html });
    blocks.push(block);
    start = nodes.indexOf(elements[last]) + 1;
  }
  insert(1, opening, { type: 'opening', editionNote, copyHtml: intro.map(node => serializeOuter(node)).join('') });
  insert(annotated, annotated, { type: 'annotation', note });
  insert(reprise - 1, reprise, { type: 'return', reflectionHtml: serializeOuter(reflection) });
  blocks.push({ type: 'prose', html: nodes.slice(start).map(node => serializeOuter(node)).join('') });
  return blocks;
}
