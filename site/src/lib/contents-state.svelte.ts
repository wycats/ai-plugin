import { afterNavigate, goto, onNavigate, snapshot } from '$app/navigation';
import { tick } from 'svelte';
import { arrivalTarget, questionAt } from './origin.ts';
import { fitHeading } from './layout.svelte.ts';
import type { Navigation } from './server/edition.ts';

export function arrive(passage: HTMLElement) {
  arrivalTarget(passage).scrollIntoView();
  passage.dataset.arrival = '';
  passage.addEventListener('blur', () => delete passage.dataset.arrival, { once: true });
  passage.focus({ preventScroll: true });
}

interface Saved {
  open: true;
  questionId: string | null;
  scrollTop: number;
  focusIndex: number;
  origin: string | null;
}

function readingLine(book: Navigation) {
  const line = document.querySelector('.reading-tools')!.getBoundingClientRect().bottom + 24;
  let last: string | null = null;
  for (const id of Object.keys(book.passages)) {
    const passage = document.getElementById(id);
    if (!passage) continue;
    last = id;
    if ((passage.querySelector('.passage') ?? passage).getBoundingClientRect().bottom > line) break;
  }
  return last;
}

export function contentsState(book: () => Navigation, chosen: () => string | null) {
  let dialog: HTMLDialogElement;
  let opener: HTMLElement;
  let heading: ReturnType<typeof fitHeading>;
  let origin = $state<string | null>(null);
  let open = $state(false);
  let closingForHistory = false;
  let initial = true;
  const toggle = () => document.querySelector<HTMLButtonElement>('.contents-toggle')!;
  const focusables = () => [...dialog.querySelectorAll<HTMLElement>('a, button, summary, [tabindex]')];

  function unfold(id: string | null) {
    for (const item of dialog.querySelectorAll<HTMLDetailsElement>('details.question')) {
      item.open = item.id === id;
    }
  }

  function show(button: HTMLElement) {
    opener = button;
    closingForHistory = false;
    dialog.showModal();
    open = true;
    heading.measure();
    dialog.scrollTop = 0;
    dialog.querySelector('button')!.focus({ preventScroll: true });
  }

  function openFrom(button: HTMLElement) {
    const { current, entrances, passages } = book();
    if (!dialog.open) {
      origin = current.role === 'story' ? readingLine(book()) : null;
      const index = questionAt(origin ?? undefined, entrances.map(q => q.passage), passages);
      if (index !== null) unfold('question-' + entrances[index].id);
      show(button);
    }
    const { openQuestion, openContents } = button.dataset;
    const id = openQuestion ?? openContents;
    if (!id) return;
    if (openQuestion) unfold(id);
    const part = document.getElementById(id)!;
    part.scrollIntoView({ block: 'start' });
    const target = openQuestion ? part.querySelector('summary')! : part;
    target.focus({ preventScroll: true });
  }

  function leave() {
    if (!dialog.open) return;
    closingForHistory = true;
    open = false;
    dialog.close();
  }

  function closed() {
    if (dialog.open) return;
    open = false;
    if (!closingForHistory) {
      const target = document.getElementById(dialog.dataset.focusTarget ?? '');
      delete dialog.dataset.focusTarget;
      (target ?? opener).focus({ preventScroll: true });
    }
    closingForHistory = false;
  }

  // Kit captures the outgoing entry before onNavigate, including goto with a hash.
  // Closing at that point keeps the modal out of the destination's focus reset.
  onNavigate(() => {
    initial = false;
    leave();
  });
  snapshot<Saved | null>({
    id: 'reading-contents',
    capture: () => dialog.open ? {
      open: true, questionId: dialog.querySelector('details.question[open]')?.id ?? null,
      scrollTop: dialog.scrollTop, focusIndex: focusables().findIndex(el => el === document.activeElement),
      origin,
    } : null,
    reset: leave,
    restore(saved) {
      const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      if (!saved || (initial && navigation?.type === 'reload')) return leave();
      origin = saved.origin;
      unfold(saved.questionId);
      show(toggle());
      const focus = focusables()[saved.focusIndex] ?? dialog.querySelector('details.question[open] summary');
      const place = () => {
        if (!dialog.open) return;
        dialog.scrollTop = saved.scrollTop;
        focus?.focus({ preventScroll: true });
      };
      place();
      void document.fonts.ready.then(place);
    },
  });

  afterNavigate(async () => {
    // Kit restores the initial snapshot synchronously after the enter callbacks.
    await tick();
    initial = false;
    if (dialog.open) return;
    origin = null;
    const question = chosen() ?? book().current.openQuestion;
    unfold(question ? 'question-' + question : null);
  });

  async function follow(event: MouseEvent) {
    if (!(event.target instanceof Element)) return;
    const summary = event.target.closest('summary');
    const question = summary?.closest<HTMLDetailsElement>('details.question');
    if (question && !question.open) {
      requestAnimationFrame(() => {
        if (dialog.open && question.open) question.scrollIntoView({ block: 'start' });
      });
    }
    const link = event.target.closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (!url.hash || url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search) return;
    const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
    if (!target) return;
    event.preventDefault();
    if (!dialog.contains(target)) {
      await goto(url, { reset: false });
      if (Object.hasOwn(book().passages, target.id)) return arrive(target);
    }
    target.scrollIntoView({ block: 'start' });
    target.focus({ preventScroll: true });
  }

  function attach(node: HTMLDialogElement) {
    dialog = node;
    heading = fitHeading(dialog.querySelector<HTMLElement>('.contents-heading')!);
    dialog.addEventListener('click', follow);
    return () => {
      heading.destroy();
      dialog.removeEventListener('click', follow);
    };
  }

  return {
    attach, openFrom, closed,
    get open() { return open; },
    get origin() { return origin; },
  };
}

export function locateSections(dialog: HTMLElement, path: string) {
  let frame: number;
  let active = true;
  function schedule() {
    if (!active) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const links = dialog.querySelectorAll<HTMLAnchorElement>('[data-section]');
      let current;
      for (const link of links) {
        const section = document.getElementById(link.dataset.section!);
        if (link.pathname === path && section && section.getBoundingClientRect().top <= 150) current = link;
        link.removeAttribute('aria-current');
      }
      current?.setAttribute('aria-current', 'location');
    });
  }
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  void document.fonts.ready.then(schedule);
  schedule();
  return () => {
    active = false;
    cancelAnimationFrame(frame);
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
  };
}
