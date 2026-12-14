<script lang="ts">
  import FoldedTab from './FoldedTab.svelte';
  let { part, label }: { part: string; label: string } = $props();
</script>

<button type="button" class="contents-door" data-open-contents={part} data-contents-door hidden>
  <FoldedTab /><span>{label}</span>
</button>
