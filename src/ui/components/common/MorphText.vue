<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

/**
 * Text-only morphing label in the brand wordmark idiom: the new text enters
 * from the right while the old text (painted from `data-morph-old` on a
 * pseudo-element) slides left and fades out. The width is carried by the
 * current label, so no layout is duplicated and screen readers only see the
 * final text. Animations start only after fonts settle and never when the
 * user prefers reduced motion.
 */
const props = withDefaults(
  defineProps<{
    text: string
    duration?: number
    labelClass?: string
    labelRole?: string
    labelAriaLive?: string
  }>(),
  { duration: 280 }
)

const ready = ref(false)
const animating = ref(false)
const oldText = ref('')
const version = ref(0)
let mounted = false

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

watch(
  () => props.text,
  (next, previous) => {
    if (!mounted || next === previous) return
    version.value += 1
    if (!ready.value || prefersReducedMotion()) {
      animating.value = false
      oldText.value = ''
      return
    }
    oldText.value = previous ?? ''
    animating.value = true
  }
)

onMounted(() => {
  mounted = true
  const arm = (): void => {
    if (mounted) ready.value = true
  }
  if (document.fonts?.ready) void document.fonts.ready.then(arm, arm)
  else window.requestAnimationFrame(arm)
})

onBeforeUnmount(() => {
  mounted = false
  ready.value = false
  animating.value = false
})
</script>

<template>
  <span
    class="morph-text"
    :class="{ 'morph-text--ready': ready }"
    :style="{ '--morph-duration': `${duration}ms` }"
  >
    <span
      :key="version"
      class="morph-text__label"
      :class="[labelClass, { 'morph-text__label--animating': animating }]"
      :data-morph-old="oldText"
      :role="labelRole"
      :aria-live="labelAriaLive"
    >{{ text }}</span>
  </span>
</template>
