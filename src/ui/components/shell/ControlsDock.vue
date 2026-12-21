<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ModeStatusBar from './ModeStatusBar.vue'
import { useSession } from '../../../app/useSession'
import { startHeld } from '../../halo-hold'
import MorphText from '../common/MorphText.vue'

const session = useSession()
const { snapshot, hud } = session
const { t } = useI18n()

const isSynop = computed(() => snapshot.value.mode === 'synoptophore')

/** Soft rainbow fingertip reply on the answer button; it fades before the next stimulus. */
const answerGlow = ref<'left' | 'right' | null>(null)
let answerGlowTimer = 0

function onAnswer(direction: 'left' | 'right'): void {
  answerGlow.value = direction
  if (answerGlowTimer !== 0) window.clearTimeout(answerGlowTimer)
  answerGlowTimer = window.setTimeout(() => {
    answerGlow.value = null
    answerGlowTimer = 0
  }, 240)
  session.answer(direction)
}

/** The Start press lights the Arena halo while held; the click still runs on release. */
function releaseStartHold(): void {
  startHeld.value = false
}

function onStartPointerDown(event: PointerEvent): void {
  if (!event.isPrimary || hud.value.primary.disabled) return
  startHeld.value = true
}

watch(
  () => hud.value.primary.disabled,
  (disabled) => {
    if (disabled) releaseStartHold()
  }
)

onMounted(() => {
  window.addEventListener('pointerup', releaseStartHold)
  window.addEventListener('pointercancel', releaseStartHold)
  window.addEventListener('blur', releaseStartHold)
})

onBeforeUnmount(() => {
  window.removeEventListener('pointerup', releaseStartHold)
  window.removeEventListener('pointercancel', releaseStartHold)
  window.removeEventListener('blur', releaseStartHold)
  if (answerGlowTimer !== 0) window.clearTimeout(answerGlowTimer)
  releaseStartHold()
})

/**
 * Legacy enablement of the side buttons (`main:src/ui/view-controller.ts`): the
 * buttons are only dimmed by the pause lock, and every illegal answer is refused by
 * the machine instead. The coordinate reset is not one of them: it follows the HUD
 * model, or the arrow stays bright through a pause where the gate refuses the move.
 */
const sideDisabled = computed(() => snapshot.value.gate === 'paused')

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
      :class="startClasses"
      :disabled="hud.primary.disabled"
      @pointerdown="onStartPointerDown"
      @click="session.primary()"
    ><MorphText :text="t(hud.primary.labelKey)" /></button>

    <!-- Logic: Motor/Sensory Switcharoos -->
    <div id="action-buttons">
      <button
        type="button"
        class="action-btn"
        :class="{ 'answer-glow': answerGlow === 'left' }"
        id="btn-left"
        data-hint="hintBtnLeft"
        :aria-label="t('leftBtn')"
        :style="{ display: isSynop ? 'none' : 'flex' }"
        :disabled="sideDisabled"
        @click="onAnswer('left')"
      >
        <span>◀</span>
        <div class="btn-label" data-i18n="leftBtn">{{ t('leftBtn') }}</div>
      </button>
      <button
        type="button"
        class="action-btn"
        id="btn-reset"
        data-hint="hintBtnReset"
        :aria-label="t('resetBtn')"
        :style="{ display: isSynop ? 'flex' : 'none' }"
        :disabled="hud.reset.visible && hud.reset.disabled"
        @click="session.resetTarget()"
      >
        <span>🔄</span>
        <div class="btn-label" data-i18n="resetBtn">{{ t('resetBtn') }}</div>
      </button>
      <button
        type="button"
        class="action-btn"
        :class="{ 'answer-glow': answerGlow === 'right' }"
        id="btn-right"
        data-hint="hintBtnRight"
        :aria-label="t('rightBtn')"
        :style="{ display: isSynop ? 'none' : 'flex' }"
        :disabled="sideDisabled"
        @click="onAnswer('right')"
      >
        <span>▶</span>
        <div class="btn-label" data-i18n="rightBtn">{{ t('rightBtn') }}</div>
      </button>
    </div>
  </section>
</template>
