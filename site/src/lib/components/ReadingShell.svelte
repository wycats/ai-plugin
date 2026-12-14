<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Navigation } from '#lib/server/edition.ts';
  import Contents from './Contents.svelte';
  import ContentsDoor from './ContentsDoor.svelte';
  import ReadingEdge from './ReadingEdge.svelte';
  import ReadingIndex from './ReadingIndex.svelte';

  let { navigation, children }: { navigation: Navigation; children: Snippet } = $props();
  let { current, editionCopy } = $derived(navigation);
</script>

<a class="skip-link" href="#reading">Skip to text</a>
<div class="reading-tools">
  <button class="paper-choice" hidden>Use dark paper</button>
  <Contents {navigation} />
</div>
<main id="reading" tabindex="-1">
  {#if current.role !== 'story'}<ReadingEdge where="head" addressed={editionCopy.addressed} />{/if}
  {@render children()}
  <footer>
    {#if current.role !== 'story'}<ReadingEdge where="foot" />{/if}
    {#if editionCopy.footer.statement}<p>{editionCopy.footer.statement}</p>{/if}
    <p class="foot-doors" data-contents-door hidden>
      {#each editionCopy.footer.doors as door}<ContentsDoor {...door} />{/each}
    </p>
    <p>{#each editionCopy.footer.links as link, i}{i ? ' · ' : ''}<a href={link.href}>{link.label}</a>{/each}</p>
    <noscript>
      <section class="plain-index">
        <h2>Index of readings</h2>
        <p><a href="/">{navigation.storyTitle}</a></p>
        <ReadingIndex groups={navigation.indexGroups} current={current.publicUrl} withIds={false} />
      </section>
    </noscript>
  </footer>
</main>
