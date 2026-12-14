<script lang="ts">
  import '#lib/styles/paper.css';
  import '#lib/styles/typography.css';
  import '#lib/styles/contents.css';
  import '#lib/styles/marginalia.css';
  import '#lib/styles/print.css';
  import ReadingShell from '#lib/components/ReadingShell.svelte';
  import type { LayoutProps } from './$types';

  let { data, children }: LayoutProps = $props();

  // Client navigation keeps the document that the server hook styled.
  $effect(() => {
    document.body.className = data.current.bodyClasses.join(' ');
  });
</script>

<ReadingShell navigation={data}>{@render children()}</ReadingShell>
