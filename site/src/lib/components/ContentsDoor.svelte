<script lang="ts">
  import { paper } from '../paper.svelte.ts';
  import FoldedTab from './FoldedTab.svelte';
  let { part, label }: { part: string; label: string } = $props();
</script>

<button type="button" class="contents-door" data-open-contents={part} data-contents-door hidden={!paper.mounted}>
  <FoldedTab /><span>{label}</span>
</button>
