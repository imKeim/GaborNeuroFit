<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { snapshot, hud, settings } = session
const { t } = useI18n()

/**
 * The wordmark drops to its initials only when the full name would be clipped: the
 * threshold depends on the device font, so it is measured, not guessed with a media
 * query. The heading stays the single text node of the reference build — a wrapper
 * span would add a node to every parity snapshot — so the decision only rewrites its
 * text, and Twemoji re-renders the 🧿 on the next frame.
 */
const FULL_TEXT = 'GaborNeuroFit'
const FULL_BRAND = `🧿 ${FULL_TEXT}`
const SHORT_BRAND = '🧿 GNF'
/**
 * Minimum air between the wordmark and the first circle. The full name is 139.3 px of
 * text and the slot is 154 px on a 412 px phone, so a 12 px gap left 2.7 px of slack
 * (and 14 px left 0.7 px): a font rounding was enough to flip the mark. 16 px puts the
 * switch at ~418 px, which keeps a 412 px phone on its initials and a 430 px phone on
 * the full name, both with room to spare (decision 32).
 */
const BRAND_GAP = 16

const titleEl = ref<HTMLElement | null>(null)
let measureObserver: ResizeObserver | null = null
let measureFrame = 0

/** The live state, plain: comparing text would fight Twemoji, which removes the 🧿. */
let brandIsCompact = false

/**
 * The initials are short, not small: the wordmark keeps its display size in both
 * states, so the decision is measured at the size the brand actually renders at.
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
  if (!heading) return
  // The landscape shield hides the shell: there is no layout to measure and no brand
  // to shorten, so the hidden DOM must not carry the compact class.
  if (heading.clientWidth === 0) return

  // Ask the layout itself instead of re-deriving the width: swap the full wordmark in,
  // read whether it overflows its own box, and put the live text back untouched.
  // `scrollWidth` already accounts for the device font and the Twemoji image, so the
  // decision survives letterspacing, zoom and the icon's fixed display size.
  const logo = heading.querySelector('img')
  const fullMarkup = `${logo ? logo.outerHTML : '🧿'} ${FULL_TEXT}`
  const live = heading.innerHTML
  const hadCompact = brandIsCompact
  if (hadCompact) heading.classList.remove('brand-compact')
  heading.innerHTML = fullMarkup
  // A range over the content, not `scrollWidth`: the latter never reports less than
  // the box, so the reserved gap would read as a permanent overflow.
  const range = document.createRange()
  range.selectNodeContents(heading)
  const needed = range.getBoundingClientRect().width
  const overflowing = needed + BRAND_GAP > heading.clientWidth
  heading.innerHTML = live
  if (hadCompact) heading.classList.add('brand-compact')

  if (overflowing !== brandIsCompact) setBrand(overflowing)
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
        :aria-label="t('ariaMute')"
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
        :aria-label="t('ariaPause')"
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
        :aria-label="t('ariaInfo')"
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
        :aria-label="t('ariaStats')"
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
        :aria-label="t('ariaSettings')"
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
