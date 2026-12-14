<script lang="ts">
  import { getProvenance } from '../provenance.svelte.ts';
  const provenance = getProvenance();
  let { label }: { label: string } = $props();
  let info = $derived(provenance.returnInfo);
</script>

<a data-return-to-reading href={info?.href ?? "/"}><span class="edge-label" data-return-label>{info?.label ?? label}</span><span class="edge-cue" data-origin-cue>{#if info}{' '}<span class="cue-chapter">{info.chapter || 'opening'}</span><span class="visually-hidden">, {info.section}: </span><span class="cue-excerpt">“{info.excerpt}”</span>{/if}</span></a>
