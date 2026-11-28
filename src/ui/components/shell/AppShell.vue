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
import { mountTwemoji } from '../../theme/twemoji'

const session = useSession()
const { overlay, feedback, fusionTestActive, dialog } = session
const { t } = useI18n()

useHotkeys({
  primary: () => session.primary(),
  answer: (direction) => session.answer(direction),
  togglePause: () => session.togglePause(),
  toggleMute: () => session.toggleMute(),
  // `main:onEscape`: inside the L/R test the first Escape leaves the test and keeps
  // the sheet, the next one closes the sheet itself. A legacy dialog sits above the
  // sheet, so it answers first (`main:showCustomConfirm` cancels on Escape).
  closeOverlay: () => {
    if (dialog.value) session.resolveDialog(false)
    else if (fusionTestActive.value) session.toggleFusionTest()
    else session.closeOverlay()
  },
  isOverlayOpen: () => overlay.value !== null || dialog.value !== null,
})

/** #app-wrapper is the Vue mount point declared in index.html. */
onMounted(() => {
  document.getElementById('app-wrapper')?.classList.add('loaded')
  mountTwemoji()
})

onBeforeUnmount(() => {
  session.detachArena()
})

/** The portrait shield lives outside the app, so its label is written by hand. */
watchEffect(() => {
  const label = document.getElementById('rotation-text')
  if (label) label.textContent = t('lblRotationBlock')
})

/** Legacy portal behaviour: the app shell loses its blur behind an open dialog. */
watch(overlay, (open) => {
  document.body.classList.toggle('modal-is-open', open !== null)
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
  <Teleport to="#modal-layer">
    <!-- The two legacy dialogs are always present and only swap `modal-open` (main). -->
    <DialogHost />

    <div
      v-if="overlay"
      class="shell-layer"
      :class="{ 'shell-layer--clear': fusionTestActive }"
      @click.self="session.closeOverlay()"
    >
      <SettingsModal v-if="overlay === 'settings'" />
      <StatsModal v-else-if="overlay === 'stats'" />
      <InfoModal v-else-if="overlay === 'info'" />
    </div>
  </Teleport>
</template>
