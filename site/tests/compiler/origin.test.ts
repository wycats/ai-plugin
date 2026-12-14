import { expect, test } from 'vitest';
import { arrivalFrom, carry, questionAt, returnAction } from '../../src/lib/origin.ts';

const passages = {
  opening: { chapter: '', section: '', excerpt: 'Opening…' },
  first: { chapter: 'i', section: 'Starting', excerpt: 'Start…' },
  second: { chapter: 'i', section: 'Starting', excerpt: 'Continue…' },
  annotated: { chapter: 'ii', section: 'Working', excerpt: 'Work…' },
  last: { chapter: 'ii', section: 'Working', excerpt: 'Finish…' },
};
const context = { passages, noteAnchor: 'annotated', questions: ['result', 'express'] };
const paths = new Set(['/trying', '/style', '/readings/a', '/readings/b']);
const base = 'https://example.org/readings/a';
const chosen = arrivalFrom('?from=annotated&note=annotated&question=result', context);

test('only a recognized passage grants a return, and only its attached note can reopen', () => {
  for (const search of ['', '?from=unknown&question=other', '?from=toString', '?note=annotated']) {
    const direct = arrivalFrom(search, context);
    expect(direct).toEqual({ passage: null, note: false, question: null });
    expect(returnAction(direct, passages)).toBeNull();
  }
  expect(returnAction(arrivalFrom('?question=express', context), passages)).toBeNull();
  expect(returnAction(arrivalFrom('?from=opening', context), passages)?.section).toBe('The opening');
  expect(returnAction(arrivalFrom('?from=first&note=first', context), passages)).toEqual({
    ...passages.first, label: 'Return to the passage', href: '/?resume=first#first',
  });
  expect(returnAction(chosen, passages)).toEqual({
    ...passages.annotated, label: 'Return to the note', href: '/?note=annotated#annotated',
  });
});

test('the same passage, note and question survive hops between every route depth', () => {
  for (const source of ['/', ...paths]) {
    for (const target of paths) {
      const url = new URL(carry(target + '#section', new URL(source, base), chosen, paths));
      expect(url.pathname).toBe(target);
      expect(url.hash).toBe('#section');
      expect(arrivalFrom(url.search, context)).toEqual(chosen);
    }
  }
  const relative = new URL(carry('b?question=express#chapter', base, chosen, paths));
  expect(relative.pathname).toBe('/readings/b');
  expect(relative.hash).toBe('#chapter');
  expect(arrivalFrom(relative.search, context)).toEqual({ ...chosen, question: 'express' });
});

test('a new passage clears stale notes and leaves unrelated parameters alone', () => {
  const origin = arrivalFrom('?from=second', context);
  const url = new URL(carry('/style?note=annotated&from=annotated&view=all', base, origin, paths));
  expect(Object.fromEntries(url.searchParams)).toEqual({ from: 'second', view: 'all' });
  for (const href of ['/', '/?resume=first#first', '/assets/a.png', '/readings/missing',
    'https://example.net/trying', '//example.net/readings/b', 'mailto:reader@example.org']) {
    expect(carry(href, base, chosen, paths)).toBe(href);
  }
});

test('the latest reached cue in this chapter wins even when question order differs', () => {
  const cues = ['second', 'first', 'last', 'unknown'];
  expect(questionAt('opening', cues, passages)).toBeNull();
  expect(questionAt('first', cues, passages)).toBe(1);
  expect(questionAt('second', cues, passages)).toBe(0);
  expect(questionAt('annotated', cues, passages)).toBeNull();
  expect(questionAt('last', cues, passages)).toBe(2);
  expect(questionAt(undefined, cues, passages)).toBeNull();
});
