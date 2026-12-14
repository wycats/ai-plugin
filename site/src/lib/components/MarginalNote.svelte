<script lang="ts">
  import type { MarginalNoteData } from '../../../compiler/types.ts';
  import FoldedTab from './FoldedTab.svelte';
  import FolioIcon from './FolioIcon.svelte';
  import { page } from '$app/state';
  import { paper, artwork } from '../paper.svelte.ts';
  import { layout } from '../layout.svelte.ts';
  import { marginalia } from '../attachments/marginalia.ts';

  let { note, openMap }: {
    note: MarginalNoteData;
    openMap: (button: HTMLElement, beforeReturn: () => void) => void;
  } = $props();
  let { id, initial } = $derived(note);
  let { margin, compact } = $derived(initial);
  let inlineOpen = $state(true);
  let inMargin = $derived(layout.noteLayout === 'margin');
  $effect(() => {
    inlineOpen = page.url.searchParams.get('note') === id;
  });
  function keepOpen() {
    inlineOpen = true;
  }
</script>

<div class="annotated" {@attach marginalia(keepOpen)} {id} tabindex="-1" data-attachment-x={initial.attachment.x}
  data-attachment-y={initial.attachment.y} data-arrival-handle={initial.arrivalHandle}
  style:--initial-width="{margin.width}px" style:--initial-left="{margin.left}px" style:--initial-top="{margin.top}px"
  style:--compact-width="{compact.width}px" style:--compact-left="{compact.left}px" style:--compact-top="{compact.top}px"
  style:--compact-titleInset="{compact.titleInset}px" style:--compact-fadeStart="{compact.fadeStart}%" style:--compact-fadeEnd="{compact.fadeEnd}%">
  <p class="passage">{@html note.beforeHtml}<span class="annotation-anchor" id="{id}-phrase">{@html note.anchorHtml}</span>{@html note.afterHtml}</p>
  <svg class="tether" aria-hidden="true"><g class="underlines"></g><path class="connector"></path></svg>
  <button class="note-toggle" aria-expanded={inlineOpen} aria-controls="{id}-note" hidden={!paper.mounted || inMargin}
    onclick={() => { inlineOpen = !inlineOpen; }}>
    <span class="note-mark" aria-hidden="true">❧</span><span>A note on this passage</span><FoldedTab />
  </button>
  <aside id="{id}-note" class="marginal-note" hidden={paper.mounted && !inMargin && !inlineOpen} aria-labelledby="{id}-title">
    <h2 id="{id}-title" class="note-title">
      <a href={note.stanceHref}><img src={artwork('/assets/illustrations/initial-i')}
        data-art="/assets/illustrations/initial-i" alt="I" class="initial" width={initial.width} height={initial.height}><span>nterpretive<br> Synthesis</span></a>
    </h2>
    <p>{note.explanation}</p>
    <button class="folio-action open-map" aria-haspopup="dialog" aria-controls="encounter" hidden={!paper.mounted}
      onclick={event => openMap(event.currentTarget, () => { if (!inMargin) keepOpen(); })}><FolioIcon /><span>Explore the map</span></button>
    <noscript><p><a href="/assets/illustrations/return-map-light.png">View the relationship map</a></p></noscript>
  </aside>
</div>
