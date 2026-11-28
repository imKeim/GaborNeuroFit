<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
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

onBeforeUnmount(clearTimers)
</script>

<template>
  <div
    id="mode-status-bar"
    :class="[swapClass, { 'hint-mode': hintKey !== null }]"
    aria-hidden="true"
  >
    <div class="status-content">
      <span><span data-i18n="lblActiveMode">{{ t('lblActiveMode') }}</span>: <strong id="val-active-mode" style="color: #007aff;">{{ modeLabel }}</strong></span>
      <span><span data-i18n="lblActiveSpeed">{{ t('lblActiveSpeed') }}</span>: <strong id="val-active-speed">{{ speedLabel }}</strong></span>
    </div>
    <div id="status-hint">{{ hintText }}</div>
  </div>
</template>
