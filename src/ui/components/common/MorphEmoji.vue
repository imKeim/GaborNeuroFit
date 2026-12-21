<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { parseEmoji } from '../../theme/twemoji'

/**
 * Emoji-only sibling of MorphText for the top-bar controls. Both layers are
 * real emoji glyphs so Twemoji renders them into local vectors; the outgoing
 * glyph is aria-hidden and removed when its animation ends. Reduced motion
 * swaps the glyph immediately.
 */
const props = withDefaults(defineProps<{ text: string; duration?: number }>(), { duration: 280 })

const rootEl = ref<HTMLElement | null>(null)
const leaving = ref<string | null>(null)
const version = ref(0)
let mounted = false

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function parse(): void {
  parseEmoji(rootEl.value)
}

watch(
  () => props.text,
  (next, previous) => {
    if (!mounted || next === previous) return
    version.value += 1
    if (prefersReducedMotion()) {
      leaving.value = null
      void nextTick(parse)
      return
    }
    leaving.value = previous ?? ''
    void nextTick(parse)
  }
)

onMounted(() => {
  mounted = true
  void nextTick(parse)
})
</script>

<template>
  <span
    ref="rootEl"
    class="morph-emoji"
    :class="{ 'morph-emoji--animating': leaving !== null }"
    :style="{ '--morph-duration': `${duration}ms` }"
  >
    <span
      v-if="leaving !== null"
      :key="`ghost-${version}`"
      class="morph-emoji__ghost"
      aria-hidden="true"
      @animationend="leaving = null"
    >{{ leaving }}</span>
    <span :key="`label-${version}`" class="morph-emoji__label">{{ text }}</span>
  </span>
</template>
