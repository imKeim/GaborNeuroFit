<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ModeStatusBar from './ModeStatusBar.vue'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { snapshot, hud } = session
const { t } = useI18n()

const isSynop = computed(() => snapshot.value.mode === 'synoptophore')

/**
 * Legacy enablement of the side buttons (`main:src/ui/view-controller.ts`): the
 * buttons are only dimmed by the pause lock, and every illegal answer is refused by
 * the machine instead. The reset arrow is dimmed until the alignment starts.
 */
const sideDisabled = computed(() => snapshot.value.gate === 'paused')
const resetDisabled = computed(() => {
  const current = snapshot.value
  return current.mode === 'synoptophore' ? current.phase !== 'aligning' : false
})

/** Legacy `isInitialState`: nothing has been tried yet in this modality. */
const isInitial = computed(() => {
  const current = snapshot.value
  if (current.mode === 'synoptophore') return current.phase === 'idle'
  return current.total === 0
})

const startClasses = computed(() => ({
  'victory-pulse': snapshot.value.gate === 'completed',
  'start-pulse': isInitial.value && snapshot.value.gate === 'running',
}))
</script>

<template>
  <!-- Section: Tactile Input Deck -->
  <section id="controls-layout" aria-label="Therapy Controls" :class="{ 'paused-state': snapshot.gate === 'paused' }">
    <ModeStatusBar />

    <!-- Logic: Primary Trigger (Operated strictly by State Machines) -->
    <button
      type="button"
      id="btn-start"
      data-hint="hintBtnStart"
      aria-label="Execute Primary Action"
      :class="startClasses"
      :disabled="hud.primary.disabled"
      @click="session.primary()"
    >{{ t(hud.primary.labelKey) }}</button>

    <!-- Logic: Motor/Sensory Switcharoos -->
    <div id="action-buttons">
      <button
        type="button"
        class="action-btn"
        id="btn-left"
        data-hint="hintBtnLeft"
        aria-label="Choose Left"
        :style="{ display: isSynop ? 'none' : 'flex' }"
        :disabled="sideDisabled"
        @click="session.answer('left')"
      >
        <span>◀</span>
        <div class="btn-label" data-i18n="leftBtn">{{ t('leftBtn') }}</div>
      </button>
      <button
        type="button"
        class="action-btn"
        id="btn-reset"
        data-hint="hintBtnReset"
        aria-label="Reset Coordinates"
        :style="{ display: isSynop ? 'flex' : 'none' }"
        :disabled="resetDisabled"
        @click="session.resetTarget()"
      >
        <span>🔄</span>
        <div class="btn-label" data-i18n="resetBtn">{{ t('resetBtn') }}</div>
      </button>
      <button
        type="button"
        class="action-btn"
        id="btn-right"
        data-hint="hintBtnRight"
        aria-label="Choose Right"
        :style="{ display: isSynop ? 'none' : 'flex' }"
        :disabled="sideDisabled"
        @click="session.answer('right')"
      >
        <span>▶</span>
        <div class="btn-label" data-i18n="rightBtn">{{ t('rightBtn') }}</div>
      </button>
    </div>
  </section>
</template>
