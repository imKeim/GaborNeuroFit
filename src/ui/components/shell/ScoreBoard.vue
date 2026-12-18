<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { snapshot, timerRemaining, settings, warning, feedback } = session
const { t } = useI18n()

/** Physiological constant of `main:src/ui/screen.ts`: 16 px = 1 prism diopter. */
const PIXELS_PER_PRISM_DIOPTER = 16.0

const isGabor = computed(() => snapshot.value.mode === 'gabor')
const isRds = computed(() => snapshot.value.mode === 'rds')
const isSynop = computed(() => snapshot.value.mode === 'synoptophore')

/**
 * Anti-cheat warning of the synoptophore. `main` never clears
 * `#score-text[data-warning-active]`: the Gabor and RDS boards write `"false"` on
 * every render, the synoptophore writes `"true"` while the warning is up and
 * `"false"` once its three-second timer expires, and any later synoptophore render
 * leaves the attribute alone. A session booted straight into the synoptophore
 * therefore carries no attribute at all. That is a history, not a derivation, so it
 * is kept in a ref and only the two events that write it in the reference touch it.
 */
const warningActive = computed(() => warning.value !== null)
const warningAttribute = ref<'true' | 'false' | undefined>(undefined)

watch(
  () => snapshot.value.mode,
  (mode) => {
    if (mode !== 'synoptophore') warningAttribute.value = 'false'
  },
  { immediate: true }
)

watch(warning, (value, previous) => {
  if (value !== null) warningAttribute.value = 'true'
  else if (previous !== null) warningAttribute.value = 'false'
})

const level = computed(() => snapshot.value.level)
const contrastPercent = computed(() => {
  const current = snapshot.value
  return current.mode === 'gabor' ? Math.round(current.contrast * 100) : 0
})
const streak = computed(() => {
  const current = snapshot.value
  return current.mode === 'synoptophore' ? 0 : current.streak
})

/**
 * The outcome announcement for screen readers. The score line already speaks the
 * counters; this region names the answer itself ("Correct answer" / "Wrong answer")
 * while the feedback pulse is alive, then clears so the next trial can repeat the
 * same word and be announced again. It is teleported outside `#app-wrapper`, which
 * the portal makes inert while a dialog is open.
 */
const outcomeAnnouncement = computed(() => {
  if (feedback.value === 'success') return t('answerCorrect')
  if (feedback.value === 'error') return t('answerIncorrect')
  return ''
})

const prismX = computed(() => (snapshot.value.mode === 'synoptophore' ? snapshot.value.targetX : 0))
const prismY = computed(() => (snapshot.value.mode === 'synoptophore' ? snapshot.value.targetY : 0))
const prismSign = (value: number): string => (value > 0 ? '+' : '')
const prismDelta = (value: number): string => (value / PIXELS_PER_PRISM_DIOPTER).toFixed(2)

const timerVisible = computed(() => settings.value.gabor.timerLimitMinutes > 0)
const timerText = computed(() => {
  const seconds = timerRemaining.value
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  const rest = (seconds % 60).toString().padStart(2, '0')
  return `${minutes}:${rest}`
})

const progressWidth = computed(() => {
  const current = snapshot.value
  if (current.mode !== 'synoptophore' || current.phase !== 'pulling') return '0%'
  const distance = Math.hypot(current.targetX, current.targetY)
  const start = current.pullStartDistance || 1
  const percent = Math.max(0, Math.min(100, Math.round(100 * (1 - distance / start))))
  return `${percent}%`
})
</script>

<template>
  <!-- Section: Live Telemetry Board -->
  <section id="score-board">
    <div id="score-text" aria-live="polite" aria-atomic="true" :data-warning-active="warningAttribute">
      <span v-if="warningActive" style="color: #f59e0b; font-weight: bold;">{{ t(warning!) }}</span>
      <template v-else-if="isSynop">{{ t('lblPrismDeviation') }}</template>
      <template v-else>{{ t('correctLabel') }}: <strong>{{ snapshot.score }}</strong> / {{ t('totalLabel') }}: <strong>{{ snapshot.total }}</strong></template>
    </div>

    <!-- View: Gabor Badges -->
    <div id="indicators" :style="{ display: isGabor ? 'flex' : 'none' }">
      <span class="badge badge--success"><span><span data-i18n="stage">{{ t('stage') }}</span>: <span id="current-level">{{ level }}</span>/5</span></span>
      <span class="badge badge--info"><span><span data-i18n="contrast">{{ t('contrast') }}</span>: <span id="current-contrast">{{ contrastPercent }}</span>%</span></span>
      <span id="badge-gabor-streak" class="badge badge--warning">🔥<strong id="val-gabor-streak">{{ streak }}</strong></span>
      <span id="badge-timer-gabor" class="badge badge--danger" :style="{ display: timerVisible ? 'inline-block' : 'none' }">🍅<strong id="val-timer-gabor">{{ timerText }}</strong></span>
    </div>

    <!-- View: Synoptophore Badges -->
    <div id="synop-indicators" class="indicators-panel" :style="{ display: isSynop ? 'flex' : 'none' }">
      <span id="badge-prism-x" class="badge badge--info"><span v-if="isSynop">X: <strong>{{ prismSign(prismX) }}{{ prismX }}px</strong> ({{ prismSign(prismX) }}{{ prismDelta(prismX) }}Δ)</span><span v-else>X: 0px (0.00Δ)</span></span>
      <span id="badge-prism-y" class="badge badge--danger"><span v-if="isSynop">Y: <strong>{{ prismSign(prismY) }}{{ prismY }}px</strong> ({{ prismSign(prismY) }}{{ prismDelta(prismY) }}Δ)</span><span v-else>Y: 0px (0.00Δ)</span></span>
      <span id="badge-synop-score" class="badge badge--warning">🏆<strong id="val-synop-score">{{ snapshot.score }}</strong></span>
      <span id="badge-timer-synop" class="badge badge--danger" :style="{ display: timerVisible ? 'inline-block' : 'none' }">🍅<strong id="val-timer-synop">{{ timerText }}</strong></span>
    </div>

    <!-- View: RDS Badges -->
    <div id="rds-indicators" class="indicators-panel" :style="{ display: isRds ? 'flex' : 'none' }">
      <span id="badge-rds-level" class="badge badge--success"><span v-if="isRds">{{ t('stage') }}: <strong>{{ level }}/5</strong></span><span v-else>Stage: 1/5</span></span>
      <span id="badge-rds-disparity" class="badge badge--info"><span v-if="isRds">{{ t('lblActiveDepth') }}: <strong>{{ snapshot.mode === 'rds' ? snapshot.disparity : 4 }}px</strong></span><span v-else>Depth: 4px</span></span>
      <span id="badge-rds-streak" class="badge badge--warning">🔥<strong id="val-rds-streak">{{ streak }}</strong></span>
      <span id="badge-timer-rds" class="badge badge--danger" :style="{ display: timerVisible ? 'inline-block' : 'none' }">🍅<strong id="val-timer-rds">{{ timerText }}</strong></span>
    </div>

    <!-- View: Dynamic Ocular Vergence Progress Bar -->
    <div id="synop-progress-container" class="progress-container" aria-hidden="true" :style="{ display: isSynop ? 'block' : 'none' }">
      <div id="synop-progress-bar" class="progress-bar" :style="{ width: progressWidth }"></div>
    </div>

    <!-- Accessibility: answer outcome for screen readers; visually hidden -->
    <Teleport to="body">
      <span
        id="outcome-announcer"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        style="position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); clip-path: inset(50%); white-space: nowrap; border: 0;"
      >{{ outcomeAnnouncement }}</span>
    </Teleport>
  </section>
</template>
