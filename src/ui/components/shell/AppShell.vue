<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import TopBar from './TopBar.vue'
import Arena from './Arena.vue'
import ScoreBoard from './ScoreBoard.vue'
import ControlsDock from './ControlsDock.vue'
import SettingsModal from './SettingsModal.vue'
import StatsModal from './StatsModal.vue'
import InfoModal from './InfoModal.vue'
import DialogHost from './DialogHost.vue'
import { useSession } from '../../../app/useSession'
import { useHotkeys } from '../../../app/useHotkeys'
import { createCalibrationFit } from '../../calibration-fit'
import { mountTwemoji } from '../../theme/twemoji'

const session = useSession()
const { overlay, feedback, fusionTestActive, dialog, completionReason, mode, settings, hud } = session
const { t } = useI18n()

/**
 * Design decision 13: on viewports shorter than the reference the L/R calibration
 * bar covers the bottom of the arena. The fit only exists while the test is open;
 * it writes inline sizing and asks the facade to rebuild the canvas buffer.
 */
const calibrationFit = createCalibrationFit(() => session.resize())

watch(fusionTestActive, () => calibrationFit.sync(), { flush: 'post' })

function onViewportResize(): void {
  calibrationFit.sync()
}

useHotkeys({
  primary: () => session.primary(),
  answer: (direction) => session.answer(direction),
  togglePause: () => session.togglePause(),
  toggleMute: () => session.toggleMute(),
  // `main:src/ui/controls.ts:342`: R/к is the keyboard twin of `#btn-reset`; the
  // facade refuses outside the synoptophore alignment, so no gate here.
  resetDeviation: () => session.resetTarget(),
  // `main:onEscape`: inside the L/R test the first Escape leaves the test and keeps
  // the sheet, the next one closes the sheet itself. A legacy dialog sits above the
  // sheet, so it answers first (`main:showCustomConfirm` cancels on Escape).
  closeOverlay: () => {
    if (dialog.value) session.resolveDialog(false)
    else if (fusionTestActive.value) session.toggleFusionTest()
    else session.closeOverlay()
  },
  isOverlayOpen: () => overlay.value !== null || dialog.value !== null,
  // The same source `TopBar.vue` feeds `lockedByOverlay`: while a sheet is open the
  // hotkey pass already stops above, so the HUD flag alone decides the rest.
  openPanel: (panel) => session.openOverlay(panel),
  isPanelEnabled: (panel) => !hud.value[panel].disabled,
  // `main:src/ui/controls.ts:323`: the held movement keys belong to the
  // synoptophore alignment only; the facade refuses the same conditions, this
  // gate just keeps the other modes' letters on their old meaning.
  canMoveTarget: () => {
    const s = session.snapshot.value
    return s.mode === 'synoptophore' && s.phase === 'aligning' && !s.paused
  },
  moveTarget: (dx, dy) => session.moveTarget(dx, dy),
})

/** #app-wrapper is the Vue mount point declared in index.html. */
onMounted(() => {
  document.getElementById('app-wrapper')?.classList.add('loaded')
  mountTwemoji()
  window.addEventListener('resize', onViewportResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onViewportResize)
  calibrationFit.clear()
  session.detachArena()
})

/** The portrait shield lives outside the app, so its label is written by hand. */
watchEffect(() => {
  const label = document.getElementById('rotation-text')
  if (label) label.textContent = t('lblRotationBlock')
})

/** Fullscreen reinforcement layer of the reference build (colour, never brightness). */
watch(feedback, (kind) => {
  const layer = document.getElementById('flash-overlay')
  if (!layer || kind === 'none') return
  layer.classList.remove('flash-success', 'flash-error', 'fade-out')
  void layer.offsetWidth
  layer.classList.add(kind === 'success' ? 'flash-success' : 'flash-error')
  window.setTimeout(() => {
    layer.classList.add('fade-out')
    window.setTimeout(() => layer.classList.remove('flash-success', 'flash-error', 'fade-out'), 250)
  }, 300)
})

/**
 * Award dialog of `main:src/controller/gabor.ts` and `rds.ts`: the daily limit ends
 * with the silver alert, stage 5 mastery with the gold one, and the text names the
 * limit of the module that just closed. The synoptophore has no award; the Pomodoro
 * timer keeps its own completion path.
 *
 * `main` shows the dialog after its 400 ms acknowledgement and the 6×120 ms
 * celebration flash, so the overlay never covers the reward itself.
 */
const AWARD_DELAY_MS = 400 + 6 * 120
let awardTimer = 0

watch(completionReason, (reason) => {
  window.clearTimeout(awardTimer)
  if (reason !== 'limit' && reason !== 'mastered') return
  if (mode.value === 'synoptophore') return
  const suffix = mode.value === 'rds' ? 'RDS' : ''
  const title = t(reason === 'mastered' ? `titleGold${suffix}` : `titleSilver${suffix}`)
  const text = t(reason === 'mastered' ? `sessionMastered${suffix}` : `sessionCompleted${suffix}`, {
    limit: mode.value === 'rds' ? settings.value.rds.sessionLimit : settings.value.gabor.sessionLimit,
  })
  awardTimer = window.setTimeout(() => {
    session.showAlert(title, text)
  }, AWARD_DELAY_MS)
})

onBeforeUnmount(() => {
  window.clearTimeout(awardTimer)
})
</script>

<template>
  <!-- Section: Top HUD Navigation & Trigger Panel -->
  <TopBar />

  <Arena />

  <!-- Section: Telemetry, Biofeedback & Input Deck -->
  <footer id="bottom-dock">
    <ScoreBoard />
    <ControlsDock />
  </footer>

  <!-- Block: Portal Layer Architecture -->
  <!-- `main` keeps all five dialogs in the DOM, in this order, and only swaps
       `modal-open`; there is no wrapper and the backdrop closes nothing. -->
  <Teleport to="#modal-layer">
    <SettingsModal :open="overlay === 'settings'" />

    <DialogHost />

    <InfoModal :open="overlay === 'info'" />

    <StatsModal :open="overlay === 'stats'" />
  </Teleport>
</template>
