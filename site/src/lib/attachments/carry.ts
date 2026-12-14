import { page } from '$app/state';
import { carry, type Arrival } from '../origin.ts';

const originals = new WeakMap<HTMLAnchorElement, string>();

export function carryLinks(active: () => Arrival, carryable: ReadonlySet<string>) {
  return (container: HTMLElement) => {
    const arrival = active();
    const base = page.url.href;
    for (const link of container.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      const href = originals.get(link) ?? link.getAttribute('href')!;
      originals.set(link, href);
      // Leave page-local anchors and reactive return/artwork links to their owners.
      if (href.startsWith('#') || !carryable.has(new URL(href, base).pathname)) continue;
      const next = carry(href, base, arrival, carryable);
      if (link.href !== next) link.href = next;
    }
  };
}
