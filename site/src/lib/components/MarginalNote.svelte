<script lang="ts">
  import type { MarginalNoteData } from '../../../compiler/types.ts';
  import FoldedTab from './FoldedTab.svelte';
  import FolioIcon from './FolioIcon.svelte';

  let { note }: { note: MarginalNoteData } = $props();
  let { id, initial } = $derived(note);
  let { margin, compact } = $derived(initial);
</script>

<div class="annotated" {id} tabindex="-1" data-attachment-x={initial.attachment.x}
  data-attachment-y={initial.attachment.y} data-arrival-handle={initial.arrivalHandle}
  style:--initial-width="{margin.width}px" style:--initial-left="{margin.left}px" style:--initial-top="{margin.top}px"
  style:--compact-width="{compact.width}px" style:--compact-left="{compact.left}px" style:--compact-top="{compact.top}px"
  style:--compact-titleInset="{compact.titleInset}px" style:--compact-fadeStart="{compact.fadeStart}%" style:--compact-fadeEnd="{compact.fadeEnd}%">
  <p class="passage">{@html note.beforeHtml}<span class="annotation-anchor" id="{id}-phrase">{@html note.anchorHtml}</span>{@html note.afterHtml}</p>
  <svg class="tether" aria-hidden="true"><g class="underlines"></g><path class="connector"></path></svg>
  <button class="note-toggle" aria-expanded="true" aria-controls="{id}-note" hidden>
    <span class="note-mark" aria-hidden="true">❧</span><span>A note on this passage</span><FoldedTab />
  </button>
  <aside id="{id}-note" class="marginal-note" aria-labelledby="{id}-title">
    <h2 id="{id}-title" class="note-title">
      <a href={note.stanceHref} aria-label={note.title}><img src="/assets/illustrations/initial-i-light.png"
        data-art="/assets/illustrations/initial-i" alt="" class="initial" width={initial.width} height={initial.height}><span aria-hidden="true">nterpretive<br> Synthesis</span></a>
    </h2>
    <p>{note.explanation}</p>
    <button class="folio-action open-map" aria-haspopup="dialog" aria-controls="encounter" hidden><FolioIcon /><span>Explore the map</span></button>
    <noscript><p><a href="/assets/illustrations/return-map-light.png">View the relationship map</a></p></noscript>
  </aside>
</div>
