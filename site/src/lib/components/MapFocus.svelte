<script lang="ts">
  let { prefix }: { prefix: string } = $props();
</script>

<svg class="map-focus" viewBox="0 0 1050 680" role="img" aria-labelledby="{prefix}-title">
  <title id="{prefix}-title">Hypothesis Evaluating asks what the result establishes. Hypothesis Forming asks what this now leads us to expect.</title>
  <defs>
    <filter id="{prefix}-soft-edge"><feGaussianBlur stdDeviation="5"/></filter>
    <mask id="{prefix}-window">
      <path fill="white" filter="url(#{prefix}-soft-edge)" d="M 8 8 H 930 Q 955 8 955 45 L 950 145 Q 1040 155 1040 210 L 1040 300 Q 1015 334 952 350 L 925 390 Q 940 430 945 490 L 960 610 Q 975 662 910 675 H 130 Q 18 675 8 625 Z"/>
    </mask>
  </defs>
  <image data-art-deferred data-art="/assets/illustrations/return-map" width="1536" height="1024" mask="url(#{prefix}-window)"/>
</svg>
