<script lang="ts">
  import '#lib/styles/paper.css';
  import '#lib/styles/typography.css';
  import '#lib/styles/contents.css';
  import '#lib/styles/marginalia.css';
  import '#lib/styles/print.css';
  import { afterNavigate, onNavigate } from '$app/navigation';
  import { tick } from 'svelte';
  import { arrive } from '#lib/contents-state.svelte.ts';
  import { measureLayout } from '#lib/layout.svelte.ts';
  import ReadingShell from '#lib/components/ReadingShell.svelte';
  import type { LayoutProps } from './$types';

  let { data, children }: LayoutProps = $props();

  // Client navigation keeps the document that the server hook styled.
  $effect(() => {
    document.body.className = data.current.bodyClasses.join(' ');
    if (data.current.role !== 'story') measureLayout(null);
  });

  afterNavigate(async ({ type, to }) => {
    if (to?.url.pathname !== '/' || type === 'popstate') return;
    if (type === 'enter') {
      const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      if (entry?.type === 'back_forward') return;
    }
    const params = to.url.searchParams;
    const note = params.get('note') === data.returnAnchor;
    const id = params.get('resume') ?? (note ? data.returnAnchor : null);
    if (!id || !Object.hasOwn(data.passages, id)) return;
    await tick();
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    if (location.href !== to.url.href || document.querySelector('dialog[open]')) return;
    const passage = document.getElementById(id)!;
    arrive(passage);
    if (note && id === data.returnAnchor && document.body.dataset.noteLayout === 'inline') {
      passage.querySelector<HTMLButtonElement>('.note-toggle')!.focus({ preventScroll: true });
    }
  });

  onNavigate(({ type, to, from, complete }) => {
    if (!to || type !== 'link' || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches ||
        to.url.pathname === from?.url.pathname || to.url.searchParams.has('resume') || to.url.searchParams.has('note')) return;
    return new Promise<void>(resolve => {
      document.startViewTransition(async () => {
        resolve();
        await complete.catch(() => {});
      });
    });
  });
</script>

<ReadingShell navigation={data}>{@render children()}</ReadingShell>
