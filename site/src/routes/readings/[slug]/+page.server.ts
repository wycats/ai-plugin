import { getEdition, getPageData } from '#lib/server/edition.ts';
import type { EntryGenerator, PageServerLoad } from './$types';

export const entries: EntryGenerator = () => getEdition().manifest.routes
  .filter(route => route.role === 'reading')
  .map(({ slug }) => ({ slug }));

export const load: PageServerLoad = ({ params }) => getPageData('/readings/' + params.slug);
