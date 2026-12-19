<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import TimerCapsule from './TimerCapsule.vue'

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
const SHORT_BRAND = 'GNF'
const APP_VERSION = '2.0.0'
/**
 * Minimum air between the wordmark and the first circle. The full name is 139.3 px of
 * text and the slot is 154 px on a 412 px phone, so a 12 px gap left 2.7 px of slack
 * (and 14 px left 0.7 px): a font rounding was enough to flip the mark. 16 px puts the
 * switch at ~418 px, which keeps a 412 px phone on its initials and a 430 px phone on
 * the full name, both with room to spare (decision 32).
 */
const BRAND_GAP = 16
/** Air kept before the compact initials; below this the nazar mark stands alone. */
const COMPACT_GAP = 4

const titleEl = ref<HTMLElement | null>(null)
const nameEl = ref<HTMLElement | null>(null)
const brandButtonEl = ref<HTMLButtonElement | null>(null)
const aboutEl = ref<HTMLElement | null>(null)
let measureObserver: ResizeObserver | null = null
let measureFrame = 0

type BrandMode = 'full' | 'compact' | 'mark'

/** The live state, plain: comparing text would fight Twemoji, which removes the 🧿. */
let brandMode: BrandMode = 'full'

/**
 * Three measured states, never clipped text: the full name when it fits with the
 * reference gap, the initials when they still clear the capsule, and the nazar mark
 * alone when even GNF would be crowded (360 px and narrower in the wider capsule).
 */
function setBrand(mode: BrandMode): void {
  const heading = titleEl.value
  const name = nameEl.value
  if (!heading || !name) return
  brandMode = mode
  heading.classList.toggle('brand-compact', mode !== 'full')
  heading.classList.toggle('brand-mark-only', mode === 'mark')
  name.textContent = mode === 'full' ? FULL_TEXT : SHORT_BRAND
}

function measureBrand(): void {
  const heading = titleEl.value
  const name = nameEl.value
  if (!heading || !name) return
  // The landscape shield hides the shell: there is no layout to measure and no brand
  // to shorten, so the hidden DOM must not carry the compact class.
  if (heading.clientWidth === 0) return

  const available = heading.clientWidth
  // Ask the layout itself instead of re-deriving the width: swap the full wordmark in
  // with the name visible, read its natural width together with the circular mark,
  // then measure the initials if the full name does not fit.
  heading.classList.remove('brand-compact', 'brand-mark-only')
  name.textContent = FULL_TEXT
  const range = document.createRange()
  range.selectNodeContents(heading)
  const fullWidth = range.getBoundingClientRect().width
  let next: BrandMode
  if (fullWidth + BRAND_GAP <= available) {
    next = 'full'
  } else {
    name.textContent = SHORT_BRAND
    range.selectNodeContents(heading)
    const compactWidth = range.getBoundingClientRect().width
    next = compactWidth + COMPACT_GAP <= available ? 'compact' : 'mark'
  }
  setBrand(next)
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
  document.removeEventListener('pointerdown', onOutsidePointerDown)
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

/** The nazar hides the author card: a small Easter egg for the curious. */
const aboutOpen = ref(false)

function toggleAbout(): void {
  aboutOpen.value = !aboutOpen.value
}

function closeAbout(restoreFocus = false): void {
  if (!aboutOpen.value) return
  aboutOpen.value = false
  if (restoreFocus) brandButtonEl.value?.focus()
}

function onHeaderKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !aboutOpen.value) return
  event.preventDefault()
  event.stopPropagation()
  closeAbout(true)
}

function onOutsidePointerDown(event: PointerEvent): void {
  if (!aboutOpen.value) return
  const target = event.target as Node | null
  if (!target) return
  if (aboutEl.value?.contains(target) || brandButtonEl.value?.contains(target)) return
  closeAbout()
}

watch(aboutOpen, (open) => {
  if (open) document.addEventListener('pointerdown', onOutsidePointerDown)
  else document.removeEventListener('pointerdown', onOutsidePointerDown)
})

watch(overlayOpen, (open) => {
  if (open) closeAbout()
})

/**
 * Hover policy of `main:src/ui/hint.ts`: the pause button announces what the next
 * press will do, the rest announce their own action, and gameplay controls stay
 * silent on hover (their hints are action-only and shown once per page load).
 */
const hoverHints = {
  brand: 'hintBrand',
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
  <header
    id="top-bar"
    role="banner"
    :class="{ 'locked-state': snapshot.gate === 'completed' }"
    @keydown.escape="onHeaderKeydown"
  >
    <h1 id="app-title" ref="titleEl" aria-label="Gabor Neuro Fit">
      <button
        id="btn-brand"
        ref="brandButtonEl"
        type="button"
        class="brand-mark"
        :aria-label="t('ariaBrand')"
        aria-haspopup="dialog"
        :aria-expanded="aboutOpen"
        :aria-controls="aboutOpen ? 'brand-about' : undefined"
        @pointerenter="enterMouse(hoverHints.brand)"
        @pointerleave="leave()"
        @focusin="enterFocus(hoverHints.brand)"
        @focusout="leave()"
        @click="toggleAbout"
      >🧿</button>
      <span ref="nameEl" class="brand-name">GaborNeuroFit</span>
    </h1>

    <Transition name="brand-about">
      <div
        v-if="aboutOpen"
        id="brand-about"
        ref="aboutEl"
        class="brand-about"
        role="dialog"
        aria-modal="false"
        :aria-label="t('brandAboutLabel')"
      >
        <div class="brand-about__head">
          <span class="brand-about__name">GaborNeuroFit</span>
          <span class="brand-about__version">v{{ APP_VERSION }}</span>
        </div>
        <p class="brand-about__text">{{ t('brandAboutText') }}</p>
        <p class="brand-about__egg">{{ t('brandAboutEgg') }}</p>
        <a
          class="brand-about__link"
          href="https://github.com/imKeim/GaborNeuroFit/tree/dev"
          target="_blank"
          rel="noopener noreferrer"
        >{{ t('brandAboutSource') }}</a>
      </div>
    </Transition>

    <nav id="top-controls" aria-label="Application Tools">
      <TimerCapsule />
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
