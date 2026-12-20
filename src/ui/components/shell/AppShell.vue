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
import { installPressSound } from '../../sound/press-sound'
import { awardFor } from '../../award'
import { createCalibrationFit } from '../../calibration-fit'
import { mountTwemoji } from '../../theme/twemoji'
import { installAssetGuard } from '../../asset-guard'
import { installHintClickGuard } from '../../hint-affordance'
import { installKeyboardModality } from '../../keyboard-modality'

const session = useSession()
const { overlay, feedback, fusionTestActive, dialog, completionReason, mode, settings, hud } = session
const { t } = useI18n()

/**
 * Design decision 13: on viewports shorter than the reference the L/R calibration
 * bar covers the bottom of the arena. The fit only exists while the test is open;
 * it writes inline sizing and asks the facade to rebuild the canvas buffer.
 */
const calibrationFit = createCalibrationFit(() => session.resize())

/**
 * One delegated tick for every interface control: `press-sound.ts` owns the list of
 * controls that already answer with a cue of their own (clinical trigger, answers,
 * reset, export, calibration nudges) so none of them ticks twice.
 */
let stopPressSound: (() => void) | undefined
let stopAssetGuard: (() => void) | undefined
let stopHintClickGuard: (() => void) | undefined
let stopKeyboardModality: (() => void) | undefined

watch(fusionTestActive, () => calibrationFit.sync(), { flush: 'post' })

function onViewportResize(): void {
  calibrationFit.sync()
}

/**
 * `#app-wrapper` eases its `max-height` for ~350 ms after a viewport change, so the
 * resize above measures a layout that is still moving (84.484 → 92.688 px at
 * 1280×820) and lands 9 px short of the designed gap. The settled event is the
 * only reliable moment for the second measurement; a timer would race the easing.
 */
function onWrapperSettled(event: TransitionEvent): void {
  if (event.propertyName === 'max-height' && fusionTestActive.value) calibrationFit.sync()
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
  // Toggle source of the panel keys: the key that opened its sheet closes it, any
  // other panel key switches in place (`openOverlay` keeps the pause of the first).
  activeSheet: () => overlay.value,
  // A legacy dialog sits above the sheets and the L/R test lives inside settings,
  // so neither may be closed or switched from under by a panel key.
  modalBlocksHotkeys: () => dialog.value !== null || fusionTestActive.value,
  // The same source `TopBar.vue` feeds `lockedByOverlay`: a greyed button stays
  // greyed on the keyboard, except that an open sheet keeps its own key live so it
  // can be switched. `#top-bar.locked-state` kills the whole bar while completed.
  openPanel: (panel) => session.openOverlay(panel),
  isPanelEnabled: (panel) =>
    session.snapshot.value.gate !== 'completed' && (!hud.value[panel].disabled || overlay.value !== null),
  // `main:src/ui/controls.ts:323`: the held movement keys belong to the
  // synoptophore alignment only; the facade refuses the same conditions, this
  // gate just keeps the other modes' letters on their old meaning.
  canMoveTarget: () => {
    const s = session.snapshot.value
    return s.mode === 'synoptophore' && s.phase === 'aligning' && s.gate === 'running'
  },
  moveTarget: (dx, dy) => session.moveTarget(dx, dy),
})

/** #app-wrapper is the Vue mount point declared in index.html. */
onMounted(() => {
  const wrapper = document.getElementById('app-wrapper')
  wrapper?.classList.add('loaded')
  wrapper?.addEventListener('transitionend', onWrapperSettled)
  mountTwemoji()
  stopHintClickGuard = installHintClickGuard()
  stopKeyboardModality = installKeyboardModality()
  stopAssetGuard = installAssetGuard()
  stopPressSound = installPressSound(() => session.uiSound('click'))
  window.addEventListener('resize', onViewportResize)
})

onBeforeUnmount(() => {
  document.getElementById('app-wrapper')?.removeEventListener('transitionend', onWrapperSettled)
  window.removeEventListener('resize', onViewportResize)
  stopPressSound?.()
  stopAssetGuard?.()
  stopHintClickGuard?.()
  stopKeyboardModality?.()
  calibrationFit.clear()
  session.detachArena()
})

/** The portrait shield lives outside the app, so its label is written by hand. */
watchEffect(() => {
  const label = document.getElementById('rotation-text')
  if (label) label.textContent = t('lblRotationBlock')
  const minLabel = document.getElementById('min-size-text')
  if (minLabel) minLabel.textContent = t('lblMinWindow')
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
 * End-of-session dialogs. The rules live in `src/ui/award.ts`: the daily limit ends
 * with the silver alert, stage 5 mastery with the gold one, the text names the limit
 * of the module that just closed, and the Pomodoro timer ends with the 🍅 alert.
 * The synoptophore has no module award.
 *
 * `main` shows the module dialog after its 400 ms acknowledgement and the 6×120 ms
 * celebration flash, so the overlay never covers the reward itself. The timer alert
 * of `main:src/app.ts` appears at once, in every mode.
 */
let awardTimer = 0

watch(completionReason, (reason) => {
  window.clearTimeout(awardTimer)
  const award = awardFor(reason, mode.value, settings.value)
  if (!award) return
  const title = t(award.titleKey)
  const text = t(award.textKey, { ...award.params })
  const show = (): void => {
    session.showAlert(title, text)
  }
  if (award.delayMs === 0) show()
  else awardTimer = window.setTimeout(show, award.delayMs)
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
