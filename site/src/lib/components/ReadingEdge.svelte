<script lang="ts">
  import ReturnLink from './ReturnLink.svelte';
  let { where, addressed = '' }: { where: 'head' | 'foot'; addressed?: string } = $props();
</script>

<p class="reading-edge reading-edge-{where}"><ReturnLink label="Building together" /><span class="edge-note" data-edge-note>, the essay this reading accompanies{#if addressed}. <span class="edge-addressed">{addressed}</span>{/if}</span></p>
