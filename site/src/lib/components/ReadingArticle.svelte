<script lang="ts">
  import type { CompiledPage } from '../../../compiler/types.ts';
  import Artwork from './Artwork.svelte';
  import EditionNote from './EditionNote.svelte';
  import MarginalNote from './MarginalNote.svelte';
  import ReadingArrival from './ReadingArrival.svelte';
  import RelationshipDialog from './RelationshipDialog.svelte';

  let { reading }: { reading: CompiledPage } = $props();
  let meta = $derived(reading.pageMeta);
  let annotation = $derived(reading.role === 'story' && reading.blocks.find(block => block.type === 'annotation'));
</script>

<svelte:head>
  <title>{meta.titleTag}</title>
  <meta name="description" content={meta.description}>
  <link rel="canonical" href={meta.canonical}>
  <meta property="og:type" content={meta.og.type}>
  <meta property="og:site_name" content={meta.og.siteName}>
  <meta property="og:title" content={meta.og.title}>
  <meta property="og:description" content={meta.og.description}>
  <meta property="og:url" content={meta.og.url}>
  <meta property="og:image" content={meta.og.image}>
  <meta property="og:image:width" content={String(meta.og.width)}>
  <meta property="og:image:height" content={String(meta.og.height)}>
  <meta property="og:image:alt" content={meta.og.alt}>
  <meta name="twitter:card" content={meta.twitterCard}>
</svelte:head>

<article class="prose">
  {#if reading.role === 'story'}
    {#each reading.blocks as block}
      {#if block.type === 'prose'}
        {@html block.html}
      {:else if block.type === 'opening'}
        <div class="cycle-spread cycle-opening">
          <EditionNote copy={block.editionNote} />
          <div class="cycle-copy">{@html block.copyHtml}</div>
          <Artwork />
        </div>
      {:else if block.type === 'annotation'}
        <MarginalNote note={block.note} />
      {:else}
        <div class="cycle-spread cycle-return"><Artwork reprise />{@html block.reflectionHtml}</div>
      {/if}
    {/each}
  {:else}
    <ReadingArrival {reading} />
    {@html reading.restHtml}
  {/if}
</article>
{#if annotation}<RelationshipDialog relationship={annotation.note.relationship} />{/if}
