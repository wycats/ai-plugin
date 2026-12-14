<script lang="ts">
  import type { Navigation } from '#lib/server/edition.ts';
  import CloseMark from './CloseMark.svelte';
  import FoldedTab from './FoldedTab.svelte';
  import FolioIcon from './FolioIcon.svelte';
  import QuestionGuide from './QuestionGuide.svelte';
  import ReadingIndex from './ReadingIndex.svelte';
  import ReturnLink from './ReturnLink.svelte';

  let { navigation }: { navigation: Navigation } = $props();
  let { current, storySections, storyTitle, editionCopy, tryingUrl, styleUrl } = $derived(navigation);
  const active = (href: string) => current.publicUrl === href ? 'page' : undefined;
</script>

{#snippet sections(local = false)}
  {@const href = local ? current.publicUrl : '/'}
  <ul class={local ? 'local-reading' : 'story-sections'}>
    {#each local ? current.sections : storySections as section}
      <li>
        <a href="{href}#{section.id}" data-section={active(href) ? section.id : undefined}>
          <span class="entry-title">{section.title}</span>
          <span class="entry-leader" aria-hidden="true"></span>
          <span class="entry-number" aria-hidden="true">{section.number}</span>
        </a>
      </li>
    {/each}
  </ul>
{/snippet}

<button class="contents-toggle folio-action" aria-label="Contents" aria-controls="contents" aria-expanded="false" aria-haspopup="dialog" hidden>
  <FolioIcon /><span>Contents</span>
</button>
<dialog id="contents" aria-labelledby="contents-title">
  <div class="contents-heading">
    <h2 id="contents-title">Contents</h2>
    <p class="contents-parts"><a href="#contents-chapters">chapters</a><a href="#contents-questions">questions</a><a href="#contents-index">index</a></p>
    <button class="edge-close" data-close-dialog aria-label="Close contents"><CloseMark /></button>
  </div>
  <nav class="contents-body" aria-label="Building together and its readings">
    {#if current.role !== 'story'}
      <p class="contents-origin" data-origin hidden><ReturnLink label="Return to the passage" /></p>
    {/if}
    <section id="contents-chapters" class="contents-chapters" aria-label="Chapters" tabindex="-1">
      <div class="contents-column">
        <div class="story-link"><a href="/" aria-current={active('/')}><span class="entry-title">{storyTitle}</span></a></div>
        {#if current.role === 'story'}
          {@render sections()}
        {:else}
          <details class="story-outline"><summary><span>Chapters</span><FoldedTab /></summary>{@render sections()}</details>
          <div class="local-reading-heading"><a href={current.publicUrl} aria-current="page"><span class="entry-title">{current.title}</span></a></div>
          {@render sections(true)}
        {/if}
      </div>
      <div class="contents-colophon">
        <p>{editionCopy.colophon.description}</p>
        <p>{editionCopy.colophon.statement}</p>
        <p class="colophon-links"><a href={tryingUrl} aria-current={active(tryingUrl)}>Trying the plugin</a></p>
      </div>
    </section>
    <section id="contents-questions" class="contents-questions" aria-labelledby="questions-title" tabindex="-1">
      <h3 id="questions-title">Questions to begin from</h3>
      <p class="part-introduction">{editionCopy.questionsIntroduction}</p>
      {#each navigation.entrances as q}
        <details class="question" name="contents-question" id="question-{q.id}" data-passage={q.passage} open={current.openQuestion === q.id}>
          <summary>
            <span class="question-heading"><span class="question-text">{q.question}</span><span class="question-situation">{q.situation}</span></span>
            <FoldedTab />
          </summary>
          <div class="question-spread"><QuestionGuide question={q} current={current.publicUrl} /></div>
        </details>
      {/each}
    </section>
    <section id="contents-index" class="contents-index" aria-labelledby="index-title" tabindex="-1">
      <h3 id="index-title">Index of readings</h3>
      <p class="index-key">Chapter references lead to passages that cite each reading.</p>
      <ReadingIndex groups={navigation.indexGroups} current={current.publicUrl} />
    </section>
    <p class="contents-edition"><a href={tryingUrl} aria-current={active(tryingUrl)}>Trying the plugin</a> · <a href={styleUrl} aria-current={active(styleUrl)}>Style of this edition</a></p>
  </nav>
</dialog>
