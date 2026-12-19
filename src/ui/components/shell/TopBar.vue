<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import TimerCapsule from './TimerCapsule.vue'

const session = useSession()
const { snapshot, hud, settings } = session
const { t } = useI18n()

/**
 * Two stacked wordmark layers share one measured slot: the full name and the
 * initials are crossfaded while `width` eases between the two measured widths
 * (`--brand-full-w` -> `--brand-short-w`, then to zero for the bare nazar). The
 * full name stays available in the heading's `aria-label`; measuring reads each
 * layer's natural box without swapping text or classes. The wordmark never shows
 * an ellipsis or a clipped state, and transitions arm only after fonts settle so
 * initial boot does not animate.
 */
const APP_VERSION = '2.0.0'
const BRAND_GAP = 16
/** Air before the compact initials; below this the nazar mark stands alone. */
const COMPACT_GAP = 4

const titleEl = ref<HTMLElement | null>(null)
const fullLayerEl = ref<HTMLElement | null>(null)
const shortLayerEl = ref<HTMLElement | null>(null)
const brandButtonEl = ref<HTMLButtonElement | null>(null)
const aboutEl = ref<HTMLElement | null>(null)
let measureObserver: ResizeObserver | null = null
let measureFrame = 0
let armAfterMeasure = false

type BrandMode = 'full' | 'compact' | 'mark'

/** The live state: classes are rendered by Vue so HMR and re-renders keep them. */
const brandMode = ref<BrandMode>('full')
const brandReady = ref(false)

/** Apply the measured mode; CSS does the actual width and layer motion. */
function setBrand(mode: BrandMode): void {
  brandMode.value = mode
}

const brandClasses = computed(() => ({
  'brand-compact': brandMode.value !== 'full',
  'brand-mark-only': brandMode.value === 'mark',
  'brand-ready': brandReady.value,
}))

function measureBrand(): void {
  const heading = titleEl.value
  const full = fullLayerEl.value
  const short = shortLayerEl.value
  const mark = brandButtonEl.value
  if (!heading || !full || !short || !mark) return
  // The landscape shield hides the shell: there is no layout to measure and no brand
  // to shorten, so the hidden DOM must not carry the compact class.
  if (heading.clientWidth === 0) return

  const available = heading.clientWidth
  const gap = Number.parseFloat(getComputedStyle(heading).getPropertyValue('--brand-gap')) || 0
  const markWidth = mark.getBoundingClientRect().width
  const fullWidth = full.getBoundingClientRect().width
  const shortWidth = short.getBoundingClientRect().width
  heading.style.setProperty('--brand-full-w', `${fullWidth}px`)
  heading.style.setProperty('--brand-short-w', `${shortWidth}px`)

  const fullTotal = markWidth + gap + fullWidth
  const shortTotal = markWidth + gap + shortWidth
  let next: BrandMode
  if (fullTotal + BRAND_GAP <= available) {
    next = 'full'
  } else if (shortTotal + COMPACT_GAP <= available) {
    next = 'compact'
  } else {
    next = 'mark'
  }
  setBrand(next)
}

function scheduleMeasure(): void {
  cancelAnimationFrame(measureFrame)
  // Two frames: one after the current layout, one after the emoji images settle.
  measureFrame = requestAnimationFrame(() => {
    measureBrand()
    measureFrame = requestAnimationFrame(() => {
      measureBrand()
      if (armAfterMeasure) {
        armAfterMeasure = false
        brandReady.value = true
      }
    })
  })
}

function armBrandMorph(): void {
  if (brandReady.value) return
  // Remember the arming request on the pending measurement: a ResizeObserver
  // callback may cancel the scheduled pair, and the next pair must still arm.
  armAfterMeasure = true
  scheduleMeasure()
}

onMounted(() => {
  // Measure once synchronously before the first paint so the falling-back form
  // (GNF / nazar) is already in place; the async passes catch late fonts and emoji.
  measureBrand()
  scheduleMeasure()
  if (typeof ResizeObserver !== 'undefined' && titleEl.value) {
    measureObserver = new ResizeObserver(() => scheduleMeasure())
    measureObserver.observe(titleEl.value)
  }
  // Arm the width/layer transitions only after the fonts settle and their
  // measurement pass has completed, so initial boot never animates.
  if (document.fonts?.ready) {
    void document.fonts.ready.then(armBrandMorph, armBrandMorph)
  } else {
    armBrandMorph()
  }
})

onBeforeUnmount(() => {
  cancelAnimationFrame(measureFrame)
  measureObserver?.disconnect()
  document.removeEventListener('pointerdown', onOutsidePointerDown)
  armAfterMeasure = false
  brandReady.value = false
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
    <h1 id="app-title" ref="titleEl" :class="brandClasses" aria-label="Gabor Neuro Fit">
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
      <span class="brand-name"><span ref="fullLayerEl" class="brand-name__full">GaborNeuroFit</span><span ref="shortLayerEl" class="brand-name__short">GNF</span></span>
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
