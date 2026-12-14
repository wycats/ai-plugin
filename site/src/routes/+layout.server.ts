import { getLayoutData } from '#lib/server/edition.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ url }) => getLayoutData(url.pathname);
