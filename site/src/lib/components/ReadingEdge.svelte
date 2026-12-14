<script lang="ts">
  import { getProvenance } from '../provenance.svelte.ts';
  import ReturnLink from './ReturnLink.svelte';

  const provenance = getProvenance();
  let { where, addressed = '' }: { where: 'head' | 'foot'; addressed?: string } = $props();
</script>

<p class="reading-edge reading-edge-{where}"><ReturnLink label="Building together" /><span class="edge-note" data-edge-note hidden={!!provenance.returnInfo}>, the essay this reading accompanies{#if addressed}. <span class="edge-addressed">{addressed}</span>{/if}</span></p>
