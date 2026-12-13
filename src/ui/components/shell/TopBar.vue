<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { snapshot, hud, settings } = session

/**
 * The wordmark drops to its initials only when the full name would be clipped: the
 * threshold depends on the device font, so it is measured, not guessed with a media
 * query. The heading stays the single text node of the reference build — a wrapper
 * span would add a node to every parity snapshot — so the decision only rewrites its
 * text, and Twemoji re-renders the 🧿 on the next frame.
 */
const FULL_BRAND = '🧿 GaborNeuroFit'
const SHORT_BRAND = '🧿 GNF'
/** Minimum air between the wordmark and the first circle. */
const BRAND_GAP = 8

const titleEl = ref<HTMLElement | null>(null)
let measureObserver: ResizeObserver | null = null
let measureFrame = 0

/** The live state, plain: comparing text would fight Twemoji, which removes the 🧿. */
let brandIsCompact = false

/**
 * The initials keep the large display size of the full wordmark (`brand-compact` in
 * CSS): the brand is short, not smaller. Only the decision is measured at the
 * wordmark's natural size, or the compact font would feed back into the threshold.
 */
function setBrand(compact: boolean): void {
  const heading = titleEl.value
  if (!heading) return
  brandIsCompact = compact
  heading.classList.toggle('brand-compact', compact)
  heading.textContent = compact ? SHORT_BRAND : FULL_BRAND
}

function measureBrand(): void {
  const heading = titleEl.value
  const bar = heading?.closest<HTMLElement>('#top-bar')
  const controls = bar?.querySelector<HTMLElement>('#top-controls')
  if (!heading || !bar || !controls) return

  // The heading is a flex item whose width follows its own content, so measuring it
  // would feed the decision back into itself. What the row can give is stable: the
  // bar's inner width minus the circles, with a guaranteed gap.
  const style = getComputedStyle(bar)
  const inner = bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  // The landscape shield hides the shell: there is no layout to measure and no brand
  // to shorten, so the hidden DOM must not carry the compact class.
  if (inner <= 0) return
  const available = inner - controls.getBoundingClientRect().width - BRAND_GAP

  // Measure the full name even while the short one is shown, then put the live text
  // back untouched (innerHTML keeps the Twemoji image).
  const current = heading.innerHTML
  const hadCompact = brandIsCompact
  heading.classList.remove('brand-compact')
  heading.textContent = FULL_BRAND
  const range = document.createRange()
  range.selectNodeContents(heading)
  const needed = range.getBoundingClientRect().width
  heading.innerHTML = current
  if (hadCompact) heading.classList.add('brand-compact')

  const compact = needed > available
  if (compact !== brandIsCompact) setBrand(compact)
}

function scheduleMeasure(): void {
  cancelAnimationFrame(measureFrame)
  // Two frames: one after the current layout, one after the emoji images settle.
  measureFrame = requestAnimationFrame(() => {
    measureBrand()
    measureFrame = requestAnimationFrame(measureBrand)
  })
}

onMounted(() => {
  scheduleMeasure()
  if (typeof ResizeObserver !== 'undefined' && titleEl.value) {
    measureObserver = new ResizeObserver(scheduleMeasure)
    measureObserver.observe(titleEl.value)
  }
  // Late webfonts and the twemoji swap change the intrinsic width.
  void document.fonts?.ready.then(scheduleMeasure)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(measureFrame)
  measureObserver?.disconnect()
})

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
    <h1 id="app-title" ref="titleEl" aria-label="Gabor Neuro Fit">🧿 GaborNeuroFit</h1>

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
