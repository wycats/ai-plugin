<script lang="ts">
  import type { CompiledPage } from '../../../compiler/types.ts';
  import FoldedTab from './FoldedTab.svelte';
  let { reading }: { reading: Exclude<CompiledPage, { role: 'story' }> } = $props();
  let questions = $derived(reading.besideQuestions);
</script>

<header class="reading-arrival">
  <div class="arrival-title">
    {@html reading.titleHtml}
    {#if reading.readingKind}<p class="reading-kind">{reading.readingKind}</p>{/if}
  </div>
  <div class="arrival-intro">
    {@html reading.introHtml}
    <aside class="reading-beside" aria-label="Questions in Building together" data-beside-notes hidden={!questions.length}>
      <div class="beside-group" data-membership hidden={!questions.length}>
        <p class="beside-label">{questions.length > 1 ? 'Related questions' : 'Related question'}</p>
        {#each questions as q}
          <section class="beside-question" data-question={q.id}>
            <p class="beside-text">{q.question}</p>
            <p class="beside-role">{q.role}</p>
            <button type="button" class="beside-open" data-open-question="question-{q.id}" data-beside hidden>
              <FoldedTab /><span data-open-label>Open this question</span>
            </button>
          </section>
        {/each}
      </div>
    </aside>
  </div>
</header>
