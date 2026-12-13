<script setup lang="ts">
import { computed } from 'vue'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { snapshot, hud, settings } = session

const muted = computed(() => settings.value.system.muted)
const pauseGlyph = computed(() => (snapshot.value.gate === 'paused' ? '▶️' : '⏸️'))

/**
 * The reference derives the HUD lock from the session, never from an open dialog:
 * `canPause` stays true while paused, so the top-bar controls behind the sheet are
 * not dimmed. The HUD model folds `overlayOpen` into `locked`, so the shell drops
 * that term while a dialog owns the screen.
 */
const overlayOpen = computed(() => session.overlay.value !== null)
const lockedByOverlay = (disabled: boolean): boolean => disabled && !overlayOpen.value

/**
 * Hover policy of `main:src/ui/hint.ts`: the pause button announces what the next
 * press will do, the rest announce their own action, and gameplay controls stay
 * silent on hover (their hints are action-only and shown once per page load).
 */
const hoverHints = {
  mute: 'hintBtnMute',
  info: 'hintBtnInfo',
  stats: 'hintBtnStats',
  settings: 'hintBtnSettings',
} as const

const pauseHintKey = computed(() => (snapshot.value.gate === 'paused' ? 'hintBtnResume' : 'hintBtnPause'))

function enterMouse(key: string): void {
  session.hoverHint(key)
}

function enterFocus(key: string): void {
  session.hoverHint(key, true)
}

function leave(): void {
  session.hoverHint(null)
}
</script>

<template>
  <!-- Section: Top HUD Navigation & Trigger Panel -->
  <header id="top-bar" role="banner" :class="{ 'locked-state': snapshot.gate === 'completed' }">
    <h1 id="app-title" aria-label="Gabor Neuro Fit">🧿 GaborNeuroFit</h1>

    <nav id="top-controls" aria-label="Application Tools">
      <button
        id="btn-mute"
        type="button"
        class="control-btn"
        data-hint="hintBtnMute"
        aria-label="Toggle Sound"
        :disabled="hud.mute.disabled"
        @pointerenter="enterMouse(hoverHints.mute)"
        @pointerleave="leave()"
        @focusin="enterFocus(hoverHints.mute)"
        @focusout="leave()"
        @click="session.toggleMute()"
      >{{ muted ? '🔇' : '🔊' }}</button>
      <button
        id="btn-pause"
        type="button"
        class="control-btn"
        data-hint="hintBtnPause"
        aria-label="Pause Session"
        :disabled="lockedByOverlay(hud.pause.disabled)"
        @pointerenter="enterMouse(pauseHintKey)"
        @pointerleave="leave()"
        @focusin="enterFocus(pauseHintKey)"
        @focusout="leave()"
        @click="session.togglePause()"
      >{{ pauseGlyph }}</button>
      <button
        id="btn-info"
        type="button"
        class="control-btn"
        data-hint="hintBtnInfo"
        aria-label="Clinical Handbook"
        :disabled="lockedByOverlay(hud.info.disabled)"
        @pointerenter="enterMouse(hoverHints.info)"
        @pointerleave="leave()"
        @focusin="enterFocus(hoverHints.info)"
        @focusout="leave()"
        @click="session.openOverlay('info')"
      >ℹ️</button>
      <button
        id="btn-stats"
        type="button"
        class="control-btn"
        data-hint="hintBtnStats"
        aria-label="Patient Dashboard"
        :disabled="lockedByOverlay(hud.stats.disabled)"
        @pointerenter="enterMouse(hoverHints.stats)"
        @pointerleave="leave()"
        @focusin="enterFocus(hoverHints.stats)"
        @focusout="leave()"
        @click="session.openOverlay('stats')"
      >📊</button>
      <button
        id="btn-settings"
        type="button"
        class="control-btn"
        data-hint="hintBtnSettings"
        aria-label="Therapy Settings"
        :disabled="lockedByOverlay(hud.settings.disabled)"
        @pointerenter="enterMouse(hoverHints.settings)"
        @pointerleave="leave()"
        @focusin="enterFocus(hoverHints.settings)"
        @focusout="leave()"
        @click="session.openOverlay('settings')"
      >🛠️</button>
    </nav>
  </header>
</template>
