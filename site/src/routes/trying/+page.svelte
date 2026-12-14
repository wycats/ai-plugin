<script lang="ts">
  import ReadingArticle from '#lib/components/ReadingArticle.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
</script>

<ReadingArticle reading={data.reading} />
