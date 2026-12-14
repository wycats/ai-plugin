<script lang="ts">
  import { paper } from '../paper.svelte.ts';
  import { getProvenance } from '../provenance.svelte.ts';
  import type { CompiledPage } from '../../../compiler/types.ts';
  import FoldedTab from './FoldedTab.svelte';

  const provenance = getProvenance();
  let { reading }: { reading: Exclude<CompiledPage, { role: 'story' }> } = $props();
  let questions = $derived(reading.besideQuestions);
  let chosen = $derived(provenance.chosen);
  let later = $derived(chosen && !questions.some(q => q.id === chosen?.id));
</script>

{#snippet openQuestion(id: string)}
  <button type="button" class="beside-open" data-open-question="question-{id}" data-beside hidden={!paper.mounted}>
    <FoldedTab /><span data-open-label>{chosen?.id === id ? 'Back to this question' : 'Open this question'}</span>
  </button>
{/snippet}

<header class="reading-arrival">
  <div class="arrival-title">
    {@html reading.titleHtml}
    {#if reading.readingKind}<p class="reading-kind">{reading.readingKind}</p>{/if}
  </div>
  <div class="arrival-intro">
    {@html reading.introHtml}
    <aside class="reading-beside" aria-label="Questions in Building together" data-beside-notes hidden={!questions.length && !later}>
      {#if later && chosen}
        <div class="beside-group beside-chosen">
          <p class="beside-label">From the question</p>
          <section class="beside-question" data-question={chosen.id}>
            <p class="beside-text">{chosen.question}</p>
            {@render openQuestion(chosen.id)}
          </section>
        </div>
      {/if}
      <div class="beside-group" data-membership hidden={!questions.length}>
        <p class="beside-label">{questions.length > 1 ? 'Related questions' : 'Related question'}</p>
        {#each questions as q}
          <section class="beside-question" data-question={q.id}>
            <p class="beside-text">{q.question}</p>
            <p class="beside-role">{q.role}</p>
            {@render openQuestion(q.id)}
          </section>
        {/each}
      </div>
    </aside>
  </div>
</header>
