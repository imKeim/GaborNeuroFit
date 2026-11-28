<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { hud, settings } = session
const { t } = useI18n()

const muteLabel = computed(() => (settings.value.system.muted ? '🔇' : '🔊'))
</script>

<template>
  <header class="top">
    <h1 class="top__title">🧿 GaborNeuroFit</h1>
    <nav class="top__controls">
      <button
        id="shell-mute"
        type="button"
        class="top__btn"
        :aria-label="t('ariaMute')"
        @mouseenter="session.showHint('hintBtnMute')"
        @click="session.toggleMute()"
      >{{ muteLabel }}</button>
      <button
        id="shell-pause"
        type="button"
        class="top__btn"
        :disabled="hud.pause.disabled"
        :aria-label="t('ariaPause')"
        @mouseenter="session.showHint('hintBtnPause')"
        @click="session.togglePause()"
      >{{ t(hud.pause.labelKey) }}</button>
      <button
        id="shell-info"
        type="button"
        class="top__btn"
        :disabled="hud.info.disabled"
        :aria-label="t('ariaInfo')"
        @mouseenter="session.showHint('hintBtnInfo')"
        @click="session.openOverlay('info')"
      >ℹ️</button>
      <button
        id="shell-stats"
        type="button"
        class="top__btn"
        :disabled="hud.stats.disabled"
        :aria-label="t('ariaStats')"
        @mouseenter="session.showHint('hintBtnStats')"
        @click="session.openOverlay('stats')"
      >📊</button>
      <button
        id="shell-settings"
        type="button"
        class="top__btn"
        :disabled="hud.settings.disabled"
        :aria-label="t('ariaSettings')"
        @mouseenter="session.showHint('hintBtnSettings')"
        @click="session.openOverlay('settings')"
      >🛠️</button>
    </nav>
  </header>
</template>

<style scoped>
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: min(600px, 92vw);
  padding: 10px 14px;
  border-radius: 12px;
  background: #1c2331;
  border: 1px solid rgba(255, 255, 255, 0.05);
}

.top__title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #3b90ff;
}

.top__controls {
  display: flex;
  gap: 8px;
}

.top__btn {
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 50%;
  background: #263042;
  color: #f1f3f9;
  font-size: 15px;
  cursor: pointer;
}

.top__btn:disabled {
  opacity: 0.35;
  cursor: default;
}

@media (max-width: 480px) {
  .top {
    padding: 8px 10px;
  }

  .top__title {
    font-size: 13px;
    white-space: nowrap;
  }

  .top__controls {
    gap: 5px;
  }

  .top__btn {
    width: 30px;
    height: 30px;
    font-size: 13px;
  }
}
</style>


