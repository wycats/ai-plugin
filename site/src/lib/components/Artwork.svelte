<script lang="ts">
  import { artwork } from '../paper.svelte.ts';
  let { reprise = false }: { reprise?: boolean } = $props();
  const base = '/assets/illustrations/diagram-recomposed';
  const alt = 'Our understanding of what we are building guides what we notice and pursue. What we encounter can revise that understanding. The lettering and returning penwork form a continuous composition.';
  let href = $derived(artwork(base));
</script>

<figure id={reprise ? 'return-cycle' : 'opening-cycle'} class="manuscript-cycle" class:cycle-reprise={reprise}>
  <a class="illustration-link" {href} data-art-link={base} aria-label="Open the understanding diagram at full size">
    <img src="{base}-light.png" data-art={base} class="art-light" loading="lazy" width="1536" height="1024" {alt}>
    <img src="{base}-dark.png" class="art-dark" loading="lazy" width="1536" height="1024" {alt}>
  </a>
  <figcaption><a {href} data-art-link={base}>Open the illustration</a></figcaption>
</figure>
