<script setup lang="ts">
/**
 * Twemoji heavy check / cross as inline SVG paths. Inline vectors are anti-aliased
 * at any fractional browser zoom and take the exact palette colour via currentColor,
 * unlike a CSS mask rasterised at a fractional pixel size.
 */
defineProps<{ kind: 'check' | 'cross' }>()

const PATHS = {
  check:
    'M34.459 1.375c-1.391-.902-3.248-.506-4.149.884L13.5 28.17l-8.198-7.58c-1.217-1.125-3.114-1.051-4.239.166-1.125 1.216-1.051 3.115.166 4.239l10.764 9.952s.309.266.452.359c.504.328 1.07.484 1.63.484.982 0 1.945-.482 2.52-1.368L35.343 5.524c.902-1.39.506-3.248-.884-4.149z',
  cross:
    'M21.533 18.002L33.768 5.768c.976-.976.976-2.559 0-3.535-.977-.977-2.559-.977-3.535 0L17.998 14.467 5.764 2.233c-.976-.977-2.56-.977-3.535 0-.977.976-.977 2.559 0 3.535l12.234 12.234L2.201 30.265c-.977.977-.977 2.559 0 3.535.488.488 1.128.732 1.768.732s1.28-.244 1.768-.732l12.262-12.263 12.234 12.234c.488.488 1.128.732 1.768.732.64 0 1.279-.244 1.768-.732.976-.977.976-2.559 0-3.535L21.533 18.002z',
} as const
</script>

<template>
  <svg
    class="outcome-state__icon"
    viewBox="0 0 36 36"
    aria-hidden="true"
    focusable="false"
    shape-rendering="geometricPrecision"
  >
    <path :d="PATHS[kind]" fill="currentColor" />
  </svg>
</template>
