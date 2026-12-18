<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { snapshot, settings, hintKey } = session
const { t } = useI18n()

const modeLabel = computed(() => {
  const current = snapshot.value
  const activePresetKey = current.mode === 'gabor' ? settings.value.gabor.preset : current.mode
  const key = `lblCompactPreset${activePresetKey.charAt(0).toUpperCase()}${activePresetKey.slice(1)}`
  return t(key)
})

const speedLabel = computed(() => {
  const current = snapshot.value
  if (current.mode === 'synoptophore') {
    return t('statusBarSynopSpeed', { seconds: (settings.value.synop.pullSpeed / 1000).toFixed(1) })
  }
  if (current.mode === 'rds') {
    return t('statusBarRdsSpeed', {
      size: settings.value.rds.dotSize,
      density: Math.round(settings.value.rds.density * 100),
    })
  }
  return t('statusBarUnitSeconds', { seconds: current.flashDurationMs })
})

/**
 * @description Hint presentation of `main:src/ui/hint.ts`: the mode line exits
 * upwards, the hint rolls in, and a hint that replaces another hint rolls instead
 * of blinking. The text is only cleared when the bar returns to the mode line, so
 * a second hover during the roll can never leave an empty line.
 */
const hintText = ref('')
const swapClass = ref<'' | 'hint-swap-out' | 'hint-swap-in'>('')
/** Roll duration of `#mode-status-bar.hint-swap-*` in the reference stylesheet. */
const SWAP_MS = 250

let swapTimer = 0
let frameHandle = 0

function clearTimers(): void {
  if (swapTimer !== 0) window.clearTimeout(swapTimer)
  if (frameHandle !== 0) window.cancelAnimationFrame(frameHandle)
  swapTimer = 0
  frameHandle = 0
}

watch(hintKey, (next, previous) => {
  clearTimers()

  if (next === null) {
    swapClass.value = ''
    hintText.value = ''
    return
  }

  const text = t(next)
  if (previous === null || previous === next) {
    swapClass.value = ''
    hintText.value = text
    return
  }

  swapClass.value = 'hint-swap-out'
  swapTimer = window.setTimeout(() => {
    swapTimer = 0
    hintText.value = text
    swapClass.value = 'hint-swap-in'
    frameHandle = window.requestAnimationFrame(() => {
      frameHandle = 0
      if (swapClass.value === 'hint-swap-in') swapClass.value = ''
    })
  }, SWAP_MS)
})

/**
 * The columns share one line while they fit; the browser does the wrapping itself, so
 * the layout never disagrees with the decision. When a second line appears the bar is
 * only `1.6em` tall, so the two rows are compared by their vertical position and the
 * `status-stacked` class grows the bar, animated by CSS.
 */
const barEl = ref<HTMLElement | null>(null)
const stacked = ref(false)
let measureObserver: ResizeObserver | null = null
let measureFrame = 0

function measureColumns(): void {
  const bar = barEl.value
  const content = bar?.querySelector<HTMLElement>('.status-content')
  // The landscape shield hides the shell: there is no layout to measure.
  if (!bar || !content || bar.clientWidth === 0) return

  const [first, second] = content.children
  if (!first || !second) return
  stacked.value = second.getBoundingClientRect().top - first.getBoundingClientRect().top > 2
}

function scheduleMeasure(): void {
  cancelAnimationFrame(measureFrame)
  measureFrame = requestAnimationFrame(() => {
    measureColumns()
    measureFrame = requestAnimationFrame(measureColumns)
  })
}

watch([modeLabel, speedLabel], scheduleMeasure, { flush: 'post' })

onMounted(() => {
  scheduleMeasure()
  if (typeof ResizeObserver !== 'undefined' && barEl.value) {
    measureObserver = new ResizeObserver(scheduleMeasure)
    measureObserver.observe(barEl.value)
  }
  void document.fonts?.ready.then(scheduleMeasure)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(measureFrame)
  measureObserver?.disconnect()
  clearTimers()
})
</script>

<template>
  <div
    id="mode-status-bar"
    ref="barEl"
    :class="[swapClass, { 'hint-mode': hintKey !== null, 'status-stacked': stacked }]"
  >
    <div class="status-content">
      <span><span data-i18n="lblActiveMode">{{ t('lblActiveMode') }}</span>: <strong id="val-active-mode" style="color: var(--color-accent-text);">{{ modeLabel }}</strong></span>
      <span><span data-i18n="lblActiveSpeed">{{ t('lblActiveSpeed') }}</span>: <strong id="val-active-speed">{{ speedLabel }}</strong></span>
    </div>
    <div id="status-hint" aria-live="polite" aria-atomic="true">{{ hintText }}</div>
  </div>
</template>
