<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import RollingDigits from './RollingDigits.vue'
import OutcomeGlyph from './OutcomeGlyph.vue'
import FluidChip from './FluidChip.vue'

const session = useSession()
const { snapshot, warning, feedback, lastOutcome } = session
const { t, locale } = useI18n()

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

const level = computed(() => {
  const current = snapshot.value
  return current.mode === 'synoptophore' ? 1 : current.level
})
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

/**
 * The outcome chip keeps its last kind mounted while its slot collapses; both
 * palettes stay stacked inside the chip and crossfade when the answer flips, so
 * no text/icon/border is ever recreated in one frame.
 */
const shownOutcome = ref<'success' | 'error' | null>(null)
const outcomePulse = ref(false)
let outcomePulseTimer = 0

function triggerOutcomePulse(): void {
  if (outcomePulseTimer !== 0) window.clearTimeout(outcomePulseTimer)
  outcomePulse.value = false
  void nextTick(() => {
    outcomePulse.value = true
    outcomePulseTimer = window.setTimeout(() => {
      outcomePulse.value = false
      outcomePulseTimer = 0
    }, 260)
  })
}

watch(lastOutcome, (kind) => {
  if (kind === 'success' || kind === 'error') {
    shownOutcome.value = kind
    triggerOutcomePulse()
    scheduleMeasure()
  }
})
const outcomeVisible = computed(() => {
  if (lastOutcome.value === 'none' || warningActive.value || isSynop.value) return false
  return shownOutcome.value !== null
})

/**
 * The visible pill follows the width of the answer it currently shows, not the
 * widest of the two labels. Both labels stay mounted in the hidden sizer so the
 * ResizeObserver sees locale and font changes; switching correct ↔ wrong morphs
 * the slot between the two measured widths while the layers crossfade.
 */
const outcomeWidths = ref<Record<'success' | 'error', number>>({ success: 0, error: 0 })
const successMeasureEl = ref<HTMLElement | null>(null)
const errorMeasureEl = ref<HTMLElement | null>(null)
const outcomeWidth = computed(() => (shownOutcome.value ? outcomeWidths.value[shownOutcome.value] : 0))
let measureObserver: ResizeObserver | null = null

function measureOutcomeWidths(): void {
  const read = (element: HTMLElement | null, previous: number): number => {
    if (!element) return previous
    const width = element.getBoundingClientRect().width
    return width > 0 ? width : previous
  }
  const success = read(successMeasureEl.value, outcomeWidths.value.success)
  const error = read(errorMeasureEl.value, outcomeWidths.value.error)
  if (
    Math.abs(success - outcomeWidths.value.success) > 0.05 ||
    Math.abs(error - outcomeWidths.value.error) > 0.05
  ) {
    outcomeWidths.value = { success, error }
  }
}

function scheduleMeasure(): void {
  void nextTick(measureOutcomeWidths)
}

watch([() => t('answerCorrect'), () => t('answerIncorrect'), locale], scheduleMeasure)

onMounted(() => {
  scheduleMeasure()
  void document.fonts?.ready.then(scheduleMeasure)
  if (typeof ResizeObserver !== 'undefined') {
    measureObserver = new ResizeObserver(() => measureOutcomeWidths())
    if (successMeasureEl.value) measureObserver.observe(successMeasureEl.value)
    if (errorMeasureEl.value) measureObserver.observe(errorMeasureEl.value)
  }
  window.addEventListener('resize', scheduleMeasure)
})

onBeforeUnmount(() => {
  measureObserver?.disconnect()
  measureObserver = null
  if (outcomePulseTimer !== 0) window.clearTimeout(outcomePulseTimer)
  window.removeEventListener('resize', scheduleMeasure)
})

const prismX = computed(() => (snapshot.value.mode === 'synoptophore' ? snapshot.value.targetX : 0))
const prismY = computed(() => (snapshot.value.mode === 'synoptophore' ? snapshot.value.targetY : 0))
const prismSign = (value: number): string => (value > 0 ? '+' : '')
const prismDelta = (value: number): string => (value / PIXELS_PER_PRISM_DIOPTER).toFixed(2)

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
  <section id="score-board" :class="{ 'has-outcome': outcomeVisible }">
    <div id="score-text" aria-live="polite" aria-atomic="true" :data-warning-active="warningAttribute">
      <span v-if="warningActive" style="color: #f59e0b; font-weight: bold;">{{ t(warning!) }}</span>
      <template v-else-if="isSynop">{{ t('lblPrismDeviation') }}</template>
      <template v-else>
        {{ t('correctLabel') }}: <strong><RollingDigits :text="snapshot.score" /></strong> / {{ t('totalLabel') }}: <strong><RollingDigits :text="snapshot.total" /></strong>
      </template>
    </div>

    <!-- View: The outcome rides the badge row on desktop; tall phones stack it in its own row. -->
    <div id="score-chips">
      <span
        class="outcome-slot"
        :class="{ 'outcome-slot--visible': outcomeVisible }"
        :style="{ '--outcome-width': `${outcomeWidth}px` }"
      >
        <span class="outcome-measure" aria-hidden="true">
          <span ref="successMeasureEl" class="outcome-state outcome-state--success">
            <span class="outcome-state__layer outcome-state__layer--success">
              <OutcomeGlyph kind="check" />
              <span class="outcome-state__label">{{ t('answerCorrect') }}</span>
            </span>
          </span>
          <span ref="errorMeasureEl" class="outcome-state outcome-state--error">
            <span class="outcome-state__layer outcome-state__layer--error">
              <OutcomeGlyph kind="cross" />
              <span class="outcome-state__label">{{ t('answerIncorrect') }}</span>
            </span>
          </span>
        </span>

        <span
          v-if="shownOutcome"
          id="outcome-state"
          class="outcome-state"
          :class="{ 'outcome-state--pulse': outcomePulse }"
          aria-hidden="true"
        >
          <span
            class="outcome-state__layer outcome-state__layer--success"
            :class="{ 'is-active': shownOutcome === 'success' }"
          >
            <OutcomeGlyph kind="check" />
            <span class="outcome-state__label">{{ t('answerCorrect') }}</span>
          </span>
          <span
            class="outcome-state__layer outcome-state__layer--error"
            :class="{ 'is-active': shownOutcome === 'error' }"
          >
            <OutcomeGlyph kind="cross" />
            <span class="outcome-state__label">{{ t('answerIncorrect') }}</span>
          </span>
        </span>
      </span>

      <!-- View: Gabor Badges -->
      <div id="indicators" :style="{ display: isGabor ? 'flex' : 'none' }">
        <FluidChip class="badge--success"><span><span data-i18n="stage">{{ t('stage') }}</span>: <RollingDigits id="current-level" :text="level" />/5</span></FluidChip>
        <FluidChip class="badge--info"><span><span data-i18n="contrast">{{ t('contrast') }}</span>: <RollingDigits id="current-contrast" :text="contrastPercent" />%</span></FluidChip>
        <FluidChip id="badge-gabor-streak" class="badge--warning">🔥<strong><RollingDigits id="val-gabor-streak" :text="streak" /></strong></FluidChip>
      </div>

      <!-- View: Synoptophore Badges -->
      <div id="synop-indicators" class="indicators-panel" :style="{ display: isSynop ? 'flex' : 'none' }">
        <FluidChip id="badge-prism-x" class="badge--info"><span v-if="isSynop">X: <strong><RollingDigits :text="`${prismSign(prismX)}${prismX}px`" :duration="120" /></strong> (<RollingDigits :text="`${prismSign(prismX)}${prismDelta(prismX)}Δ`" :duration="120" />)</span><span v-else>X: 0px (0.00Δ)</span></FluidChip>
        <FluidChip id="badge-prism-y" class="badge--danger"><span v-if="isSynop">Y: <strong><RollingDigits :text="`${prismSign(prismY)}${prismY}px`" :duration="120" /></strong> (<RollingDigits :text="`${prismSign(prismY)}${prismDelta(prismY)}Δ`" :duration="120" />)</span><span v-else>Y: 0px (0.00Δ)</span></FluidChip>
        <FluidChip id="badge-synop-score" class="badge--warning">🏆<strong><RollingDigits id="val-synop-score" :text="snapshot.score" /></strong></FluidChip>
      </div>

      <!-- View: RDS Badges -->
      <div id="rds-indicators" class="indicators-panel" :style="{ display: isRds ? 'flex' : 'none' }">
        <FluidChip id="badge-rds-level" class="badge--success"><span v-if="isRds">{{ t('stage') }}: <strong><RollingDigits :text="level" />/5</strong></span><span v-else>Stage: 1/5</span></FluidChip>
        <FluidChip id="badge-rds-disparity" class="badge--info"><span v-if="isRds">{{ t('lblActiveDepth') }}: <strong><RollingDigits :text="snapshot.mode === 'rds' ? snapshot.disparity : 4" />px</strong></span><span v-else>Depth: 4px</span></FluidChip>
        <FluidChip id="badge-rds-streak" class="badge--warning">🔥<strong><RollingDigits id="val-rds-streak" :text="streak" /></strong></FluidChip>
      </div>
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
