<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import RollingDigits from './RollingDigits.vue'

const session = useSession()
const { timerRemaining, timerActive, settings } = session
const { t } = useI18n()

/** Microsoft Fluent Emoji tomato (MIT), Color SVG: crisp at every DPR and zoom. */
const tomatoSrc = `${import.meta.env.BASE_URL}ui/fluent-tomato-color.svg`

const timerFinished = computed(() => timerRemaining.value <= 0)
const timerText = computed(() => {
  const seconds = timerRemaining.value
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  const rest = (seconds % 60).toString().padStart(2, '0')
  return `${minutes}:${rest}`
})
const toggleLabel = computed(() => {
  if (timerActive.value) return t('ariaTimerPause')
  if (timerFinished.value) return t('ariaTimerRestart')
  const full = settings.value.gabor.timerLimitMinutes * 60
  return t(timerRemaining.value < full ? 'ariaTimerResume' : 'ariaTimerStart')
})
const toggleHintKey = computed(() => {
  if (timerActive.value) return 'hintTimerPause'
  if (timerFinished.value) return 'hintTimerRestart'
  const full = settings.value.gabor.timerLimitMinutes * 60
  return timerRemaining.value < full ? 'hintTimerResume' : 'hintTimerStart'
})

function enterHint(key: string): void {
  session.hoverHint(key)
}

function leaveHint(): void {
  session.hoverHint(null)
}

function focusHint(key: string): void {
  session.hoverHint(key, true)
}
</script>

<template>
  <section
    id="timer-capsule"
    class="timer-capsule"
    :class="{ 'timer-capsule--active': timerActive, 'timer-capsule--finished': timerFinished }"
    role="group"
    :aria-label="t('ariaTimerGroup')"
  >
    <button
      id="btn-timer-toggle"
      type="button"
      class="timer-round timer-round--toggle"
      :aria-label="toggleLabel"
      :aria-pressed="String(timerActive)"
      :data-hint="toggleHintKey"
      @pointerenter="enterHint(toggleHintKey)"
      @pointerleave="leaveHint()"
      @focusin="focusHint(toggleHintKey)"
      @focusout="leaveHint()"
      @click="session.toggleTimer()"
    >
      <svg v-if="!timerActive" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M7 4.2v15.6L19.2 12z" fill="currentColor" />
      </svg>
      <svg v-else viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <rect x="6" y="4" width="4.2" height="16" rx="1" fill="currentColor" />
        <rect x="13.8" y="4" width="4.2" height="16" rx="1" fill="currentColor" />
      </svg>
    </button>

    <span
      class="timer-capsule__readout"
      role="timer"
      :aria-label="t('ariaTimerReadout', { time: timerText })"
    >
      <img class="timer-capsule__tomato" :src="tomatoSrc" alt="" aria-hidden="true" draggable="false" />
      <span class="timer-capsule__time" aria-hidden="true">
        <RollingDigits :text="timerText" :duration="120" />
      </span>
    </span>

    <button
      id="btn-timer-reset"
      type="button"
      class="timer-round timer-round--reset"
      :aria-label="t('ariaTimerReset')"
      data-hint="hintTimerReset"
      @pointerenter="enterHint('hintTimerReset')"
      @pointerleave="leaveHint()"
      @focusin="focusHint('hintTimerReset')"
      @focusout="leaveHint()"
      @click="session.resetTimer()"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          d="M4.5 4.5v5.5H10"
          fill="none"
          stroke="currentColor"
          stroke-width="2.4"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <path
          d="M5.4 14.8a7.6 7.6 0 1 0 1.7-7.7L4.5 10"
          fill="none"
          stroke="currentColor"
          stroke-width="2.4"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
  </section>
</template>
