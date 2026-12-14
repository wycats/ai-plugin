<script lang="ts">
  import type { editionNote } from '../../../compiler/edition.ts';
  import ContentsDoor from './ContentsDoor.svelte';
  let { copy }: { copy: typeof editionNote } = $props();
</script>

<aside class="edition-note" aria-labelledby="edition-note-label">
  <p class="edition-label"><span id="edition-note-label">{copy.label}</span></p>
  <p>{copy.addressed}</p>
  <p>{copy.linked}</p>
  <p class="edition-doors"><ContentsDoor {...copy.questions} /> <a href={copy.trying.href}>{copy.trying.label}</a></p>
</aside>
