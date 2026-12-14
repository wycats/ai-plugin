<script lang="ts">
  import type { MarginalNoteData } from '../../../compiler/types.ts';
  import CloseMark from './CloseMark.svelte';
  import MapFocus from './MapFocus.svelte';

  let { relationship }: { relationship: MarginalNoteData['relationship'] } = $props();
</script>

<dialog id="encounter" aria-labelledby="encounter-title">
  <div class="encounter-head">
    <h2 id="encounter-title">What follows from the result</h2>
    <button class="edge-close" data-close-dialog aria-label="Close the map and return to the passage"><CloseMark /></button>
  </div>
  <p>What a result establishes can become the starting point for a new expectation. Here the finished lettering of <a href={relationship.evaluating}>Hypothesis Evaluating</a> returns to the sketched <a href={relationship.forming}>Hypothesis Forming</a>.</p>
  <div class="map-views" role="group" aria-label="Map view">
    <button id="focused-map" aria-pressed="true">This relationship</button>
    <button id="whole-map" aria-pressed="false">Full drawing</button>
    <button id="map-scale" aria-pressed="false">Larger lettering</button>
  </div>
  <figure>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard readers can scroll the enlarged map.) -->
    <div class="map-window" tabindex="0" role="region" aria-label="Illustrated relationship; scroll to read enlarged lettering">
      <MapFocus prefix="relationship" />
    </div>
    <figcaption>The sketch marks an understanding opening to revision. Any part of the work can return to it. <a href="/assets/illustrations/return-map-light.png" data-art-link="/assets/illustrations/return-map">Open the illustration at full size</a>.</figcaption>
  </figure>
</dialog>
