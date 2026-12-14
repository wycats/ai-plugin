<script lang="ts">
  import { artwork } from '../paper.svelte.ts';
  import { observeGuide } from '../attachments/guides.ts';
  import type { GuideReading, QuestionEntrance, Segment } from '../../../compiler/types.ts';
  import FoldedTab from './FoldedTab.svelte';
  import ReadingArrow from './ReadingArrow.svelte';
  import MapFocus from './MapFocus.svelte';

  let { question, current }: { question: QuestionEntrance; current: string } = $props();
  let guide = $derived(question.guide);
  let prefix = $derived('question-' + question.id);
  const active = (reading: GuideReading) => reading.publicUrl === current ? 'page' : undefined;
  const map = '/assets/illustrations/return-map';
</script>

{#snippet prose(parts: Segment[], reading: GuideReading)}
  {#each parts as part}{#if 'phrase' in part}<a class="guide-phrase" href={reading.href} aria-current={active(reading)}>{part.phrase}</a>{:else}{part.text}{/if}{/each}
{/snippet}

{#snippet noteText(reading: GuideReading, id: string)}
  <h4 {id}><a href={reading.href} aria-current={active(reading)}>{reading.title}</a></h4>
  <p>{reading.role}</p>
  {#if reading.alsoIn.length}
    <p class="also-in">Also in {#each reading.alsoIn as other, i}{i ? ', ' : ''}<button type="button" data-open-question={other.target}><FoldedTab /><span>{other.text}</span></button>{/each}</p>
  {/if}
{/snippet}

{#snippet account()}
  <div class="guide-account" data-guide-account {@attach observeGuide}>
    {#each guide.units as { note, quote, paragraphs }, i}
      {@const id = prefix + '-note-' + (i + 1)}
      <div class="guide-unit" data-reading={note.publicUrl}>
        <div class="guide-passage">
          {#if quote}
            <blockquote class="guide-quote"><p>“{@render prose(quote.segments, note)}” <cite>—&nbsp;<a href={quote.href}>{quote.label}</a></cite></p></blockquote>
          {/if}
          {#each paragraphs as parts}<p>{@render prose(parts, note)}</p>{/each}
        </div>
        <aside class="guide-note" aria-labelledby={id}>{@render noteText(note, id)}</aside>
      </div>
    {/each}
    <svg class="guide-threads" aria-hidden="true" focusable="false"></svg>
  </div>
{/snippet}

<div class="question-guide">
  <p class="guide-lead">{guide.lead}</p>
  {#if guide.main}
    <section class="guide-reading" aria-labelledby="{prefix}-reading" data-reading={guide.main.publicUrl}>
      {@render noteText(guide.main, prefix + '-reading')}
    </section>
  {/if}
  {#if question.plate}
    <div class="guide-illustrated">
      <figure class="question-plate">
        <a class="illustration-link" href={artwork(map)} data-art-link={map} aria-label="Open the full relationship drawing">
          <MapFocus prefix="guide-relationship" />
        </a>
        <figcaption>A checked result opens another question. The sketch can begin again wherever we find something to reconsider. <a href={artwork(map)} data-art-link={map}>See the full relationship drawing</a>.</figcaption>
      </figure>
      {@render account()}
    </div>
  {:else}
    {@render account()}
  {/if}
  <p class="guide-closing">{guide.closing}</p>
  {#if guide.next && guide.main}
    <p class="guide-next"><a class="reading-onward" href={guide.next.href} aria-current={active(guide.main)}><span>{guide.next.text}</span><ReadingArrow /></a></p>
  {/if}
</div>
