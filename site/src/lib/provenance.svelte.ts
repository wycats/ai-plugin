import { page } from '$app/state';
import { createContext } from 'svelte';
import { arrivalFrom, returnAction, type Arrival } from './origin.ts';
import { paper } from './paper.svelte.ts';
import type { Navigation } from './server/edition.ts';

const empty: Arrival = { passage: null, note: false, question: null };
export const [getProvenance, setProvenance] = createContext<ReturnType<typeof provenance>>();

export function provenance(navigation: () => Navigation) {
  const book = $derived(navigation());
  const arrival = $derived(!paper.mounted || book.current.role === 'story' ? empty :
    arrivalFrom(page.url.search, {
      passages: book.passages, noteAnchor: book.returnAnchor,
      questions: book.entrances.map(q => q.id),
    }));
  const returnInfo = $derived(returnAction(arrival, book.passages));
  const chosen = $derived(book.entrances.find(q => q.id === arrival.question));
  const carryable = $derived(new Set(book.carryableUrls));

  return {
    get arrival() { return arrival; },
    get returnInfo() { return returnInfo; },
    get chosen() { return chosen; },
    get carryable() { return carryable; },
  };
}
