<script lang="ts">
  import { artwork } from '../paper.svelte.ts';
  import { observeDeferredArtwork } from '../attachments/artwork.ts';
  let revealed = $state(false);
  const base = '/assets/illustrations/return-map';
  let { prefix, whole = false }: { prefix: string; whole?: boolean } = $props();
</script>

<svg class="map-focus" {@attach observeDeferredArtwork(() => { revealed = true; })} viewBox={whole ? '0 0 1536 1024' : '0 0 1050 680'} role="img" aria-labelledby="{prefix}-title">
  <title id="{prefix}-title">{whole ? 'Eight connected stances. Finished penwork and sketching coexist as understanding returns to questioning.' : 'Hypothesis Evaluating asks what the result establishes. Hypothesis Forming asks what this now leads us to expect.'}</title>
  <defs>
    <filter id="{prefix}-soft-edge"><feGaussianBlur stdDeviation="5"/></filter>
    <mask id="{prefix}-window">
      <path fill="white" filter="url(#{prefix}-soft-edge)" d="M 8 8 H 930 Q 955 8 955 45 L 950 145 Q 1040 155 1040 210 L 1040 300 Q 1015 334 952 350 L 925 390 Q 940 430 945 490 L 960 610 Q 975 662 910 675 H 130 Q 18 675 8 625 Z"/>
    </mask>
  </defs>
  <image data-art-deferred={revealed ? undefined : ''} data-art={base} href={revealed ? artwork(base) : undefined} width="1536" height="1024" mask={whole ? undefined : 'url(#' + prefix + '-window)'}/>
</svg>
