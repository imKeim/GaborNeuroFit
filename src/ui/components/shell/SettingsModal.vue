<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import SettingsGaborTab from '../settings/SettingsGaborTab.vue'
import SettingsGlobalGroup from '../settings/SettingsGlobalGroup.vue'
import SettingsHardwareTab from '../settings/SettingsHardwareTab.vue'
import SettingsRdsTab from '../settings/SettingsRdsTab.vue'
import SettingsSynopTab from '../settings/SettingsSynopTab.vue'
import { closeDialog, openDialog } from '../../portal'
import { revealInView, type ScrollReveal } from '../../scroll-reveal'
import { useSettingsEditor } from '../../settings/useSettingsEditor'
import { parseEmoji } from '../../theme/twemoji'

const props = defineProps<{ open: boolean }>()

const session = useSession()
const { settings, mode, fusionTestActive } = session
const { t, locale } = useI18n()

const { update } = useSettingsEditor()

/** The reference build writes the language of the settings object into the app. */
watch(
  () => settings.value.system.lang,
  (lang) => {
    locale.value = lang
    document.documentElement.lang = lang
  },
  { immediate: true }
)

/**
 * The sheet lives in the portal at all times, like `main:index.html`; opening only
 * adds `modal-open`, so the entrance transition runs off a style the browser has
 * already computed. Focus, mask and the Tab trap belong to the shared portal.
 */
const root = ref<HTMLElement | null>(null)

watch(
  () => props.open,
  async (open) => {
    if (!open) {
      stopReveal()
      closeDialog(root.value)
      return
    }

    // The sheet is filled with live state on the first open (`main:updatePresetUI`).
    hydrated.value = true
    // `main:updatePresetUI` re-applies the Gabor calibration floor on every open.
    raiseGaborCalibrators()
    await nextTick()
    // The reference parses the sheet the moment it opens; the observer alone would
    // land one frame later, and only when the page is allowed to paint.
    parseEmoji(root.value)
    openDialog(root.value)
  },
  { flush: 'post' }
)

/**
 * `main` fills the sheet when it opens: the pills of the closed node keep their
 * static markup (no `active`), while the Patching card ships active in
 * `main:index.html`. Until the first open the sheet therefore renders that static
 * state; every capture of a quiet screen compares like for like.
 */
const hydrated = ref(false)

/**
 * Accordion state of the reference build: one panel at a time, and the open panel
 * survives a tab switch because the component stays mounted while the sheet is open.
 */
const openAccordion = ref<number | null>(null)

/** The reveal that is scheduled or running; a newer panel or the user takes over. */
let reveal: ScrollReveal | null = null

function stopReveal(): void {
  reveal?.cancel()
  reveal = null
}

function toggleAccordion(id: number): void {
  // A header dimmed by the reference is a disabled control: the click guard lives
  // in `main` as `pointer-events: none`, so a programmatic click must be refused too.
  if (id === 4 && accordion4Disabled.value) return
  const wasOpen = openAccordion.value === id
  openAccordion.value = wasOpen ? null : id
  // One reveal at a time: the new panel (or the closed one) owns the sheet now.
  stopReveal()
  if (wasOpen) return
  // The reference brings the opened panel into view inside the scroll body only,
  // so the dialog header never leaves the screen. Its `behavior: 'smooth'` kept
  // running on top of the wheel, so the movement is driven here instead: same
  // 220 ms wait, same 12 px gap, and the first user gesture stops it.
  const header = root.value?.querySelector<HTMLElement>(`#accordion-header-${id}`)
  const scrollBody = header?.closest<HTMLElement>('.modal-scroll-body')
  if (!header || !scrollBody) return
  reveal = revealInView(scrollBody, header)
}

/**
 * `main:src/controller/settings.ts → updateVisibilityPanels`: a monocular preset
 * with 3D off makes the whole 3D group a dead end, so its header is dimmed,
 * unfocusable and the panel is collapsed.
 */
const accordion4Disabled = computed(() => {
  const preset = settings.value.gabor.preset
  const monocular = preset === 'occlusion' || preset === 'blitz'
  return !settings.value.hardware.anaglyph && monocular && mode.value !== 'synoptophore' && mode.value !== 'rds'
})

watch(accordion4Disabled, (disabled) => {
  if (disabled && openAccordion.value === 4) openAccordion.value = null
})

/**
 * `main:src/controller/settings.ts:207-222`: the Gabor engine maps the channels to a
 * phase factor, so a channel below the 127 midpoint would go negative. The sheet
 * therefore floors the Gabor fields at 127 while the synoptophore keeps the full
 * 0–255 range. RDS shares the Gabor fields, so it uses the same floor.
 */
function raiseGaborCalibrators(): void {
  if (mode.value === 'synoptophore') return
  const current = settings.value.hardware.calibrators
  if (current.r >= 127 && current.g >= 127 && current.b >= 127) return
  update({
    ...settings.value,
    hardware: {
      ...settings.value.hardware,
      calibrators: {
        r: Math.max(127, current.r),
        g: Math.max(127, current.g),
        b: Math.max(127, current.b),
      },
    },
  })
}

/** Leaving Synoptophore restores the floor for the Gabor fields. */
watch(mode, (next) => {
  if (next !== 'synoptophore') raiseGaborCalibrators()
})

/**
 * `main:app.ts:770-803`: the calibration bar is pinned to the bottom, so the sheet's
 * scroll position is saved on entry and restored when the test ends. Without this the
 * user lands at the top of the settings after every calibration.
 */
const savedScrollTop = ref<number | null>(null)

watch(fusionTestActive, async (active) => {
  const body = root.value?.querySelector<HTMLElement>('.modal-scroll-body')
  if (!body) return
  if (active) {
    savedScrollTop.value = body.scrollTop
    body.scrollTop = 0
    return
  }
  // The class swap of this tick restores the normal overflow; restore after it.
  await nextTick()
  if (savedScrollTop.value === null) return
  body.scrollTop = savedScrollTop.value
  savedScrollTop.value = null
})

/**
 * `12-calibration.css` pins `#btn-fusion-test` to the top of the sheet with
 * `order: -1` and clips that body with `overflow: hidden !important`, so the button's
 * top border sat exactly on the clip line and its whole 3 px `:focus-visible` ring lost
 * its top side (`clippedByBody = 3.00 px` — `main@a77e82e` has the same defect, and the
 * user ruled it must be fixed, not reproduced). Growing the border box 3 px upward
 * (`margin-top: -3px`) with the padding putting the content back (`padding-top: 3px`)
 * gains exactly the ring width: the content, the sheet's top and its height stay put
 * (349 → 349, 341 → 341, button 362 → 362), the clip line moves 3 px up.
 * The 14 CSS layers are byte-frozen (`npm run audit:css`), so this stays inline, like
 * the `+`/`−` centring of decision 14.
 */
const ringGap = '3px'
const scrollBody = ref<HTMLElement | null>(null)

watch(
  // The element ref is part of the source: a sheet mounted already in calibration
  // mode has no flag change to react to.
  [fusionTestActive, scrollBody],
  ([active]) => {
    if (!scrollBody.value) return
    scrollBody.value.style.marginTop = active ? `-${ringGap}` : ''
    scrollBody.value.style.paddingTop = active ? ringGap : ''
  },
  { immediate: true, flush: 'post' }
)

onBeforeUnmount(() => {
  stopReveal()
})
</script>

<template>
        <div
            id="settings-modal"
            ref="root"
            class="modal"
            :class="{ 'modal-open': open, 'modal-clear-backdrop': fusionTestActive, 'calibration-mode': fusionTestActive }"
            role="dialog" aria-modal="true" aria-labelledby="settingsTitle" tabindex="-1">
            <div class="modal-content">
                <h2 id="settingsTitle" data-i18n="settingsTitle">{{ t('settingsTitle') }}</h2>

                <!-- Logic: Symmetrical Settings Mode Switcher -->
                <nav id="settings-mode-bar" class="modal-tab-bar" aria-label="Settings Categories">
                    <button type="button" id="settings-tab-gabor" class="tab-btn" :aria-pressed="String(mode === 'gabor')" :class="{ active: mode === 'gabor' }" @click="session.setMode('gabor')">
                        <span class="tab-btn-icon">🧿</span>
                        <span class="tab-btn-text" data-i18n="tabGabor">{{ t('tabGabor') }}</span>
                    </button>
                    <button type="button" id="settings-tab-synop" class="tab-btn" :aria-pressed="String(mode === 'synoptophore')" :class="{ active: mode === 'synoptophore' }" @click="session.setMode('synoptophore')">
                        <span class="tab-btn-icon">🧲</span>
                        <span class="tab-btn-text" data-i18n="tabSynop">{{ t('tabSynop') }}</span>
                    </button>
                    <button type="button" id="settings-tab-rds" class="tab-btn" :aria-pressed="String(mode === 'rds')" :class="{ active: mode === 'rds' }" @click="session.setMode('rds')">
                        <span class="tab-btn-icon">🌫️</span>
                        <span class="tab-btn-text" data-i18n="tabRDS">{{ t('tabRDS') }}</span>
                    </button>
                </nav>

                <div class="modal-scroll-body" ref="scrollBody" tabindex="0">

                    <!-- Sub-section: Global Ergonomics (Language, Limit, Pomodoro) -->
                    <SettingsGlobalGroup :hydrated="hydrated" />

                    <!-- Group: Gabor Therapeutic Area -->

                    <SettingsGaborTab :hydrated="hydrated" :open-accordion="openAccordion" @toggle="toggleAccordion" />

                    <!-- Group: Synoptophore Therapeutic Area -->

                    <SettingsSynopTab :hydrated="hydrated" :open-accordion="openAccordion" @toggle="toggleAccordion" />


                    <!-- Group: Stereogram Therapeutic Area -->

                    <SettingsRdsTab :hydrated="hydrated" :open-accordion="openAccordion" @toggle="toggleAccordion" />
                    <!-- Group: Hardware & Calibration -->

                    <SettingsHardwareTab :hydrated="hydrated" :disabled="accordion4Disabled" :open-accordion="openAccordion" @toggle="toggleAccordion" />
                </div>
                <button type="button" id="btn-close-settings" class="close-btn" @click="session.closeOverlay()">OK</button>
            </div>
        </div>
</template>
