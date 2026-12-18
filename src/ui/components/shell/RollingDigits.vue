<script setup lang="ts">
import { ref, watch } from 'vue'

/**
 * Calendar/odometer roll for a number or short readout. The DOM text is always
 * the final value (so screen readers and tests never see an intermediate state);
 * the outgoing digit is painted from `data-old` by a clipped pseudo-element for
 * the duration of the roll. Changed digits roll in the direction of the numeric
 * change, unchanged characters stay still.
 */
const props = withDefaults(
  defineProps<{
    text: string | number
    duration?: number
  }>(),
  { duration: 200 }
)

type Direction = 'up' | 'down'

const rendered = ref<string[]>([])
const oldChars = ref<Record<number, string>>({})
const directions = ref<Record<number, Direction>>({})
const version = ref(0)

function isDigits(value: string): boolean {
  return /^\d+$/.test(value)
}

function orderOf(value: string): number | null {
  if (/^\d+$/.test(value)) return Number(value)
  const clock = /^(\d{2}):(\d{2})$/.exec(value)
  if (clock) return Number(clock[1]) * 60 + Number(clock[2])
  return null
}

function alignOld(previous: string, next: string): string[] {
  const old = Array.from(previous)
  const fresh = Array.from(next)
  if (isDigits(previous) && isDigits(next)) {
    const offset = fresh.length - old.length
    return fresh.map((_, index) => old[index - offset] ?? '')
  }
  return fresh.map((_, index) => old[index] ?? '')
}

watch(
  () => String(props.text),
  (next) => {
    const previous = rendered.value.join('')
    const fresh = Array.from(next)
    const first = rendered.value.length === 0
    const aligned = first ? fresh.map(() => '') : alignOld(previous, next)
    const oldKey = orderOf(previous)
    const newKey = orderOf(next)
    const direction: Direction = oldKey !== null && newKey !== null && newKey < oldKey ? 'down' : 'up'

    const nextOld: Record<number, string> = {}
    const nextDirs: Record<number, Direction> = {}
    if (!first) {
      for (let index = 0; index < fresh.length; index++) {
        const oldChar = aligned[index] ?? ''
        if (oldChar !== fresh[index]) {
          nextOld[index] = oldChar
          nextDirs[index] = direction
        }
      }
    }

    rendered.value = fresh
    oldChars.value = nextOld
    directions.value = nextDirs
    version.value += 1
  },
  { immediate: true }
)
</script>

<template>
  <span class="roll-number" :style="{ '--roll-duration': `${duration}ms` }">
    <span
      v-for="(char, index) in rendered"
      :key="`${version}:${index}`"
      class="roll-cell"
      :class="[
        directions[index] ? `roll-cell--${directions[index]}` : '',
        { 'roll-cell--static': !/\d/.test(char) },
      ]"
      :data-old="oldChars[index] ?? ''"
    ><span class="roll-glyph">{{ char }}</span></span>
  </span>
</template>
