import { observeGeometry } from './measure.ts';

const ns = 'http://www.w3.org/2000/svg';

export function observeGuide(account: HTMLElement) {
  return observeGeometry([account], () => draw(account));
}

// Start outside the prose column even when the linked phrase ends mid-line.
function draw(account: HTMLElement) {
  const threads = account.querySelector('.guide-threads')!;
  threads.replaceChildren();
  const box = account.getBoundingClientRect();
  if (!box.width || getComputedStyle(threads).display === 'none') return;
  for (const unit of account.querySelectorAll('.guide-unit')) {
    const line = [...unit.querySelector('.guide-phrase')!.getClientRects()].filter(rect => rect.width).at(-1);
    const column = unit.querySelector('.guide-passage')!.getBoundingClientRect();
    const title = unit.querySelector('.guide-note h4')!.getBoundingClientRect();
    if (!line) continue;
    const start = { x: column.right - box.left + 8, y: line.bottom - box.top + 2 };
    const gutter = start.x + 8;
    const end = { x: title.left - box.left - 8, y: title.top - box.top + title.height * 0.55 };
    if (end.x - gutter < 24) continue;
    const stroke = document.createElementNS(ns, 'path');
    stroke.setAttribute('d', `M${start.x},${start.y} H${gutter} C${gutter + 22},${start.y} ${end.x - 22},${end.y} ${end.x},${end.y}`);
    threads.append(stroke);
  }
}
