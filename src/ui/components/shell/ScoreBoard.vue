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

/**
 * While the window is being resized the fluid type scale changes the label widths
 * every frame: snapping the slot for that short window keeps the pill glued to the
 * new row instead of chasing it with a 240 ms width transition.
 */
const outcomeResizing = ref(false)
let outcomeResizeTimer = 0

function onWindowResize(): void {
  outcomeResizing.value = true
  scheduleMeasure()
  scheduleFit()
  if (outcomeResizeTimer !== 0) window.clearTimeout(outcomeResizeTimer)
  outcomeResizeTimer = window.setTimeout(() => {
    outcomeResizing.value = false
    outcomeResizeTimer = 0
  }, 120)
}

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

/**
 * The narrow second row is outcome + chips in one line. Rather than wrapping or
 * overflowing on a 320 px phone, measure the row's natural width (chip content +
 * padding + gaps + the active outcome label) and write `--row-scale` on the row:
 * chips, icons, gaps and the outcome pill shrink proportionally just enough to
 * fit, and return to the fluid size when there is room again.
 */
let fitFrame = 0

function visibleIndicatorPanel(): HTMLElement | null {
  for (const id of ['indicators', 'synop-indicators', 'rds-indicators']) {
    const element = document.getElementById(id)
    if (element && getComputedStyle(element).display !== 'none') return element
  }
  return null
}

function rowNeededWidth(panel: HTMLElement): number {
  let total = 0
  const gap = Number.parseFloat(getComputedStyle(panel).columnGap) || 0
  let count = 0
  for (const badge of Array.from(panel.querySelectorAll<HTMLElement>('.badge'))) {
    const style = getComputedStyle(badge)
    if (style.display === 'none') continue
    const content = badge.querySelector<HTMLElement>('.badge__content')
    if (!content) continue
    total +=
      content.getBoundingClientRect().width +
      (Number.parseFloat(style.paddingLeft) || 0) +
      (Number.parseFloat(style.paddingRight) || 0) +
      (Number.parseFloat(style.borderLeftWidth) || 0) +
      (Number.parseFloat(style.borderRightWidth) || 0)
    count += 1
  }
  if (count > 1) total += gap * (count - 1)
  if (outcomeVisible.value && shownOutcome.value) {
    const measure = document.querySelector<HTMLElement>(
      `.outcome-measure .outcome-state--${shownOutcome.value}`
    )
    const slot = document.querySelector<HTMLElement>('.outcome-slot')
    if (measure && slot) {
      const width = measure.getBoundingClientRect().width
      if (width > 0) {
        total += width + (Number.parseFloat(getComputedStyle(slot).marginRight) || 0)
      }
    }
  }
  return total
}

function fitScoreRow(): void {
  const board = document.getElementById('score-board')
  const chips = document.getElementById('score-chips')
  if (!board || !chips) return
  if (window.innerWidth > 660) {
    if (chips.style.getPropertyValue('--row-scale')) {
      chips.style.removeProperty('--row-scale')
      window.dispatchEvent(new Event('gnf-fluid-snap'))
      measureOutcomeWidths()
    }
    return
  }
  const panel = visibleIndicatorPanel()
  if (!panel) return

  // Measure the natural width at scale 1 synchronously (never painted) so the
  // result does not depend on the previously applied fit.
  chips.style.setProperty('--row-scale', '1')
  const boardStyle = getComputedStyle(board)
  const available =
    board.clientWidth -
    (Number.parseFloat(boardStyle.paddingLeft) || 0) -
    (Number.parseFloat(boardStyle.paddingRight) || 0)
  let scale = 1
  const needed = rowNeededWidth(panel)
  if (available > 0 && needed > available - 0.5) {
    scale = Math.max(0.55, Math.min(1, (available - 1.5) / needed))
    chips.style.setProperty('--row-scale', scale.toFixed(4))
    const refined = rowNeededWidth(panel)
    if (refined > available - 0.5) {
      scale = Math.max(0.55, scale * ((available - 1) / refined))
    } else if (scale < 1 && refined < available - 3) {
      scale = Math.min(1, scale * ((available - 0.5) / refined))
    }
  }
  chips.style.setProperty('--row-scale', scale.toFixed(4))
  window.dispatchEvent(new Event('gnf-fluid-snap'))
  measureOutcomeWidths()
}

function scheduleFit(): void {
  if (fitFrame !== 0) cancelAnimationFrame(fitFrame)
  fitFrame = requestAnimationFrame(() => {
    fitFrame = 0
    fitScoreRow()
  })
}

watch([() => t('answerCorrect'), () => t('answerIncorrect'), locale], scheduleMeasure)
watch([snapshot, outcomeVisible, shownOutcome, warningActive, locale], () => {
  scheduleMeasure()
  scheduleFit()
})

onMounted(() => {
  scheduleMeasure()
  scheduleFit()
  void document.fonts?.ready.then(() => {
    scheduleMeasure()
    scheduleFit()
  })
  if (typeof ResizeObserver !== 'undefined') {
    measureObserver = new ResizeObserver(() => measureOutcomeWidths())
    if (successMeasureEl.value) measureObserver.observe(successMeasureEl.value)
    if (errorMeasureEl.value) measureObserver.observe(errorMeasureEl.value)
  }
  window.addEventListener('resize', onWindowResize)
})

onBeforeUnmount(() => {
  measureObserver?.disconnect()
  measureObserver = null
  if (fitFrame !== 0) cancelAnimationFrame(fitFrame)
  if (outcomePulseTimer !== 0) window.clearTimeout(outcomePulseTimer)
  if (outcomeResizeTimer !== 0) window.clearTimeout(outcomeResizeTimer)
  window.removeEventListener('resize', onWindowResize)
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
  <section id="score-board">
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
        :class="{ 'outcome-slot--visible': outcomeVisible, 'outcome-slot--snap': outcomeResizing }"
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
