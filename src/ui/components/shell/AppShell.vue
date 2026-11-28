<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import TopBar from './TopBar.vue'
import Arena from './Arena.vue'
import ScoreBoard from './ScoreBoard.vue'
import ModeStatusBar from './ModeStatusBar.vue'
import ControlsDock from './ControlsDock.vue'
import SettingsModal from './SettingsModal.vue'
import { useSession } from '../../../app/useSession'
import { useHotkeys } from '../../../app/useHotkeys'

const session = useSession()
const { snapshot, overlay, fusionTestActive } = session
const { t } = useI18n()

const overlayTitle = computed(() => {
  if (overlay.value === 'settings') return t('ariaSettings')
  if (overlay.value === 'stats') return t('ariaStats')
  if (overlay.value === 'info') return t('ariaInfo')
  return ''
})

useHotkeys({
  primary: () => session.primary(),
  answer: (direction) => session.answer(direction),
  togglePause: () => session.togglePause(),
  toggleMute: () => session.toggleMute(),
  closeOverlay: () => session.closeOverlay(),
  isOverlayOpen: () => overlay.value !== null,
})

onMounted(() => document.body.classList.add('shell-next'))
onBeforeUnmount(() => {
  document.body.classList.remove('shell-next')
  session.detachArena()
})
</script>

<template>
  <div
    id="shell-root"
    class="shell"
    :data-phase="snapshot.phase"
    :data-total="snapshot.total"
    :data-paused="snapshot.paused"
    :data-mode="snapshot.mode"
    :data-fusion="fusionTestActive"
  >
    <TopBar />

    <main class="shell__main">
      <Arena />
      <ModeStatusBar />
    </main>

    <footer class="shell__dock">
      <ScoreBoard />
      <ControlsDock />
    </footer>

    <div
      v-if="overlay"
      class="shell__overlay"
      :class="{ 'shell__overlay--clear': fusionTestActive }"
      @click.self="session.closeOverlay()"
    >
      <SettingsModal v-if="overlay === 'settings'" />
      <section v-else class="shell__panel" role="dialog" aria-modal="true" :aria-label="overlayTitle">
        <h2 class="shell__panel-title">{{ overlayTitle }}</h2>
        <p class="shell__panel-text">{{ t('shellPlaceholder') }}</p>
        <button type="button" class="shell__panel-ok" @click="session.closeOverlay()">OK</button>
      </section>
    </div>
  </div>
</template>

<style>
body.shell-next #app-wrapper,
body.shell-next #modal-layer {
  display: none !important;
}
</style>

<style scoped>
.shell {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 16px 16px 24px;
  overflow: auto;
  background: #131a26;
  color: #f1f3f9;
  font-family: 'Overpass', system-ui, sans-serif;
}

.shell__main {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  width: 100%;
}

.shell__dock {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(600px, 92vw);
}

.shell__overlay {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(10, 14, 22, 0.72);
  backdrop-filter: blur(6px);
}

.shell__overlay--clear {
  background: transparent;
  backdrop-filter: none;
}

.shell__panel {
  width: min(460px, 90vw);
  padding: 22px;
  border-radius: 16px;
  background: #1c2331;
  border: 1px solid rgba(255, 255, 255, 0.08);
  text-align: center;
}

.shell__panel-title {
  margin: 0 0 10px;
  font-size: 18px;
  color: #3b90ff;
}

.shell__panel-text {
  margin: 0 0 18px;
  font-size: 13px;
  line-height: 1.5;
  color: #cbd5e1;
}

.shell__panel-ok {
  width: 100%;
  padding: 10px;
  border: none;
  border-radius: 10px;
  background: #2a3446;
  color: #f1f3f9;
  font-weight: 700;
  cursor: pointer;
}
</style>
