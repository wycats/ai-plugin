import { tick } from 'svelte';
import { measureLayout } from '../layout.svelte.ts';
import { paper } from '../paper.svelte.ts';
import { observeGeometry } from './measure.ts';

export function marginalia(keepOpen: () => void) {
  return (passage: HTMLElement) => {
    void paper.theme;
    const main = passage.closest('main')!;
    const note = passage.querySelector<HTMLElement>('.marginal-note')!;
    const anchor = passage.querySelector('.annotation-anchor')!;
    const initials = [...note.querySelectorAll<HTMLImageElement>('.initial')];
    const toggle = passage.querySelector('.note-toggle')!;

    async function layout() {
      const focused = document.activeElement;
      const margin = measureLayout(main);
      if (!margin) {
        if (note.contains(focused) || document.querySelector('#encounter[open]')) keepOpen();
        return;
      }
      await tick();
      if (!passage.isConnected) return;
      if (focused === toggle) note.querySelector('a')!.focus({ preventScroll: true });

      const initial = initials.find(img => img.getBoundingClientRect().width > 0) ?? initials[0];
      if (!initial) return;
      const bounds = passage.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(anchor);
      const lines = [...range.getClientRects()].filter(rect => rect.width > 0);
      const last = lines.at(-1);
      if (!last) return;
      const artBefore = initial.getBoundingClientRect();
      const entryWithinNote = artBefore.top - note.getBoundingClientRect().top + artBefore.height * Number(passage.dataset.attachmentY);
      // Preserve the accepted slight fall into the initial, deriving placement
      // from the artwork rather than a particular paragraph's line count.
      const noteTop = Math.max(64, last.bottom - bounds.top + 15 - entryWithinNote);
      note.style.setProperty('--note-offset', `${noteTop}px`);
      const art = initial.getBoundingClientRect();
      const start = { x: last.right - bounds.left, y: last.bottom - bounds.top + 3 };
      const end = {
        x: art.left - bounds.left + art.width * Number(passage.dataset.attachmentX),
        y: art.top - bounds.top + art.height * Number(passage.dataset.attachmentY),
      };
      const handle = Number(passage.dataset.arrivalHandle);
      passage.querySelector('.underlines')!.replaceChildren(...lines.map(line => {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', `M ${line.left - bounds.left} ${line.bottom - bounds.top + 3} H ${line.right - bounds.left}`);
        return path;
      }));
      passage.querySelector('.connector')!.setAttribute('d', `M ${start.x} ${start.y} C ${Math.max(start.x + 20, end.x - 60)} ${start.y + 6}, ${end.x - handle} ${end.y}, ${end.x} ${end.y}`);
    }

    void layout();
    return observeGeometry([main, passage.querySelector('.passage')!, note, ...initials], layout, initials);
  };
}
