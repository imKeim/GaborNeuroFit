<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { hud } = session
const { t } = useI18n()
</script>

<template>
  <section class="dock" aria-label="Therapy controls">
    <button
      id="shell-primary"
      type="button"
      class="dock__primary"
      data-testid="primary"
      :disabled="hud.primary.disabled"
      @mouseenter="session.showHint('hintBtnStart')"
      @click="session.primary()"
    >
      {{ t(hud.primary.labelKey) }}
    </button>

    <div class="dock__row">
      <button
        v-if="hud.left.visible"
        id="shell-left"
        type="button"
        class="dock__action"
        :disabled="hud.left.disabled"
        @mouseenter="session.showHint('hintBtnLeft')"
        @click="session.answer('left')"
      >
        <span class="dock__arrow">◀</span>
        <span class="dock__label">{{ t('leftBtn') }}</span>
      </button>
      <button
        v-if="hud.reset.visible"
        id="shell-reset"
        type="button"
        class="dock__action"
        :disabled="hud.reset.disabled"
        @mouseenter="session.showHint('hintBtnReset')"
        @click="session.resetTarget()"
      >
        <span class="dock__arrow">🔄</span>
        <span class="dock__label">{{ t('resetBtn') }}</span>
      </button>
      <button
        v-if="hud.right.visible"
        id="shell-right"
        type="button"
        class="dock__action"
        :disabled="hud.right.disabled"
        @mouseenter="session.showHint('hintBtnRight')"
        @click="session.answer('right')"
      >
        <span class="dock__arrow">▶</span>
        <span class="dock__label">{{ t('rightBtn') }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.dock {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dock__primary {
  width: 100%;
  padding: 13px 16px;
  border: none;
  border-radius: 12px;
  background: #007aff;
  color: #ffffff;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
  transition: opacity 0.2s ease;
}

.dock__primary:disabled {
  opacity: 0.45;
  cursor: default;
}

.dock__row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: 8px;
}

.dock__action {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 10px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #1c2331;
  color: #f1f3f9;
  cursor: pointer;
}

.dock__action:disabled {
  opacity: 0.4;
  cursor: default;
}

.dock__arrow {
  font-size: 14px;
  color: #3b90ff;
}

.dock__label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
}
</style>


