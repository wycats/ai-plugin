import type { Handle } from '@sveltejs/kit/hooks';
import { getEdition } from '#lib/server/edition.ts';

export const handle: Handle = ({ event, resolve }) => resolve(event, {
  transformPageChunk({ html }) {
    if (!html.includes('%reading.bodyClass%')) return html;
    const page = getEdition().pages.find(p => p.route.publicUrl === event.url.pathname);
    return html.replace('%reading.bodyClass%', page?.bodyClasses.join(' ') ?? '');
  },
});
