<script lang="ts">
  import type { MarginalNoteData } from '../../../compiler/types.ts';
  import CloseMark from './CloseMark.svelte';
  import MapFocus from './MapFocus.svelte';
  import { fitHeading } from '../layout.svelte.ts';
  import { artwork } from '../paper.svelte.ts';
  import { tick } from 'svelte';

  let { relationship }: { relationship: MarginalNoteData['relationship'] } = $props();

  let dialog: HTMLDialogElement;
  let viewport: HTMLDivElement;
  let wholeMap = $state(false);
  let enlarged = $state(false);
  let restore: () => void;

  export function show(button: HTMLElement, beforeReturn: () => void) {
    restore = async () => {
      beforeReturn();
      await tick();
      button.focus({ preventScroll: true });
    };
    dialog.showModal();
    dialog.querySelector('button')!.focus({ preventScroll: true });
  }

  function changeView(whole: boolean) {
    wholeMap = whole;
    viewport.scrollTo(0, 0);
  }
</script>

<dialog id="encounter" bind:this={dialog} closedby="any" onclose={() => restore()} aria-labelledby="encounter-title">
  <div class="encounter-head" {@attach node => fitHeading(node).destroy}>
    <h2 id="encounter-title">What follows from the result</h2>
    <button class="edge-close" data-close-dialog commandfor="encounter" command="close" onclick={() => dialog.close()} aria-label="Close the map and return to the passage"><CloseMark /></button>
  </div>
  <p>What a result establishes can become the starting point for a new expectation. Here the finished lettering of <a href={relationship.evaluating}>Hypothesis Evaluating</a> returns to the sketched <a href={relationship.forming}>Hypothesis Forming</a>.</p>
  <div class="map-views" role="group" aria-label="Map view">
    <button id="focused-map" aria-pressed={!wholeMap} onclick={() => changeView(false)}>This relationship</button>
    <button id="whole-map" aria-pressed={wholeMap} onclick={() => changeView(true)}>Full drawing</button>
    <button id="map-scale" aria-pressed={enlarged} onclick={() => { enlarged = !enlarged; }}>{enlarged ? 'Fit the leaf' : 'Larger lettering'}</button>
  </div>
  <figure>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard readers can scroll the enlarged map.) -->
    <div class="map-window" bind:this={viewport} class:enlarged tabindex="0" role="region" aria-label="Illustrated relationship; scroll to read enlarged lettering">
      <MapFocus whole={wholeMap} prefix="relationship" />
    </div>
    <figcaption>The sketch marks an understanding opening to revision. Any part of the work can return to it. <a href={artwork('/assets/illustrations/return-map')} data-art-link="/assets/illustrations/return-map">Open the illustration at full size</a>.</figcaption>
  </figure>
</dialog>
