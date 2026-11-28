<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { resolveConflicts, type SettingTrigger } from '../../../core/settings/conflicts'
import { applyPreset, detectPreset } from '../../../core/settings/presets'
import type { SettingsV2 } from '../../../core/settings/schema'
import type { GaborPreset } from '../../../core/types/clinical'
import { parseEmoji } from '../../theme/twemoji'

const session = useSession()
const { settings, mode } = session
const { t, locale } = useI18n()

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
 * The sheet is mounted only while open, while the reference build kept it in the
 * DOM and added `modal-open` from the click handler. Applying the class after the
 * first layout keeps the entrance transition of `main` instead of snapping the
 * dialog into place.
 */
const isOpen = ref(false)
const root = ref<HTMLElement | null>(null)

/** Focus cycle of `main:src/ui/modal.ts → openModal`. */
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

onMounted(async () => {
  // Flush the closed style first: the transition only runs when Chromium sees a
  // different computed value, exactly like the reference's click-time class swap.
  void root.value?.offsetWidth
  isOpen.value = true
  // `visibility: hidden` swallows focus, so the dialog is focused once the open
  // class is in the DOM.
  await nextTick()
  if (!root.value) return

  // The reference parses the sheet the moment it opens; the observer alone would
  // land one frame later, and only when the page is allowed to paint.
  parseEmoji(root.value)

  // The reference blurs the trigger, focuses the dialog (its 1 px focus ring is
  // part of the reference frame) and hands focus to the first control after 50 ms.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  root.value.focus()
  window.setTimeout(() => {
    const focusable = Array.from(root.value?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
      (element) => element.offsetWidth > 0 && element.offsetHeight > 0,
    )
    focusable[0]?.focus()
  }, 50)
})

const gabor = computed(() => settings.value.gabor)
const rds = computed(() => settings.value.rds)

/**
 * `main:src/controller/settings.ts → updateVisibilityPanels` dims the 10 Hz flicker
 * row until the stimulus is pinned, because flicker without a static patch is a
 * timing conflict.
 */
const flickerRowEnabled = computed(() => gabor.value.static)

/** Active pill of the reference build: `data-value === String(currentValue)`. */
function isActive(current: string | number | boolean, value: string): boolean {
  return String(current) === value
}

/** `data-visible-in` filter of `main:src/controller/settings.ts`. */
function visibleIn(modes: string): boolean {
  return modes.split(',').includes(session.mode.value)
}

/**
 * Accordion state of the reference build: one panel at a time, and the open panel
 * survives a tab switch because the component stays mounted while the sheet is open.
 */
const openAccordion = ref<number | null>(null)

function isAccordionOpen(id: number): boolean {
  return openAccordion.value === id
}

function toggleAccordion(id: number): void {
  const wasOpen = openAccordion.value === id
  openAccordion.value = wasOpen ? null : id
  if (wasOpen) return
  // The reference brings the opened panel into view inside the scroll body only,
  // so the dialog header never leaves the screen.
  window.setTimeout(() => {
    const header = root.value?.querySelector<HTMLElement>(`#accordion-header-${id}`)
    const scrollBody = header?.closest<HTMLElement>('.modal-scroll-body')
    if (!header || !scrollBody) return
    const offset = header.getBoundingClientRect().top - scrollBody.getBoundingClientRect().top
    scrollBody.scrollTo({ top: scrollBody.scrollTop + offset - 12, behavior: 'smooth' })
  }, 220)
}

/**
 * W3C a11y bridge of the reference build: Enter and Space activate the header.
 * A header dimmed by the reference (`pointer-events: none`) is a disabled control,
 * so it swallows the keyboard too — the click can never reach it.
 */
function onAccordionKey(event: KeyboardEvent, id: number): void {
  if (event.key !== 'Enter' && event.key !== ' ') return
  const header = event.currentTarget as HTMLElement | null
  if (header?.style.pointerEvents === 'none') return
  event.preventDefault()
  toggleAccordion(id)
}

/** Preset cards are buttons by role, so Enter and Space must apply them. */
function onPresetKey(event: KeyboardEvent, preset: GaborPreset): void {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  choosePreset(preset)
}

/** `main:src/controller/settings.ts:404`: an already active card is inert. */
function choosePreset(preset: GaborPreset): void {
  if (settings.value.gabor.preset === preset) return
  update(applyPreset(settings.value, preset))
}

function update(next: SettingsV2): void {
  session.updateSettings(next)
}

function setSystem(patch: Partial<SettingsV2['system']>): void {
  update({ ...settings.value, system: { ...settings.value.system, ...patch } })
}

/**
 * `main:src/controller/settings.ts → syncStateFromUI`: the touched control resolves
 * its conflicts first, then the preset is re-derived from the resolved flags. The
 * legacy guard is kept: a manual edit made inside `custom` never snaps back to a
 * template, because `main` only re-detects while `presetMode !== 'custom'`.
 */
function withGaborChange(patch: Partial<SettingsV2['gabor']>, trigger: SettingTrigger): SettingsV2 {
  const patched: SettingsV2 = { ...settings.value, gabor: { ...settings.value.gabor, ...patch } }
  const resolved = resolveConflicts(patched, trigger)
  if (mode.value !== 'gabor' || resolved.gabor.preset === 'custom') return resolved
  return { ...resolved, gabor: { ...resolved.gabor, preset: detectPreset(resolved) } }
}

function setGabor(patch: Partial<SettingsV2['gabor']>, trigger: SettingTrigger = null): void {
  update(withGaborChange(patch, trigger))
}

/** The crowding block is a nested object, so its pills patch one field at a time. */
function setCrowding(patch: Partial<SettingsV2['gabor']['crowding']>, trigger: SettingTrigger = null): void {
  setGabor({ crowding: { ...settings.value.gabor.crowding, ...patch } }, trigger)
}

/**
 * The synoptophore locks are the same class of exclusive pair, so they go through
 * the resolver too: the lock switched on last wins, everything else is copied.
 */
function setSynop(patch: Partial<SettingsV2['synop']>, trigger: SettingTrigger = null): void {
  update(resolveConflicts({ ...settings.value, synop: { ...settings.value.synop, ...patch } }, trigger))
}

function setRds(patch: Partial<SettingsV2['rds']>, trigger: SettingTrigger = null): void {
  update(resolveConflicts({ ...settings.value, rds: { ...settings.value.rds, ...patch } }, trigger))
}
</script>

<template>
        <div
            id="settings-modal"
            ref="root"
            class="modal"
            :class="{ 'modal-open': isOpen }"
            role="dialog" aria-modal="true" aria-labelledby="settingsTitle" tabindex="-1">
            <div class="modal-content">
                <h2 id="settingsTitle" data-i18n="settingsTitle">{{ t('settingsTitle') }}</h2>

                <!-- Logic: Symmetrical Settings Mode Switcher -->
                <nav id="settings-mode-bar" class="modal-tab-bar" aria-label="Settings Categories">
                    <button type="button" id="settings-tab-gabor" class="tab-btn" :class="{ active: mode === 'gabor' }" @click="session.setMode('gabor')">
                        <span class="tab-btn-icon">🧿</span>
                        <span class="tab-btn-text" data-i18n="tabGabor">{{ t('tabGabor') }}</span>
                    </button>
                    <button type="button" id="settings-tab-synop" class="tab-btn" :class="{ active: mode === 'synoptophore' }" @click="session.setMode('synoptophore')">
                        <span class="tab-btn-icon">🧲</span>
                        <span class="tab-btn-text" data-i18n="tabSynop">{{ t('tabSynop') }}</span>
                    </button>
                    <button type="button" id="settings-tab-rds" class="tab-btn" :class="{ active: mode === 'rds' }" @click="session.setMode('rds')">
                        <span class="tab-btn-icon">🧊</span>
                        <span class="tab-btn-text" data-i18n="tabRDS">{{ t('tabRDS') }}</span>
                    </button>
                </nav>

                <div class="modal-scroll-body" tabindex="0">

                    <!-- Sub-section: Global Ergonomics (Language, Limit, Pomodoro) -->
                    <div class="settings-group">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingLang" style="color: #cbd5e1;">{{ t('lblSettingLang') }}</span>
                                <div id="select-lang" class="pill-group">
                                    <button type="button" class="pill-btn" data-value="en" :class="{ active: isActive(settings.system.lang, 'en') }" @click="setSystem({ lang: 'en' })">🇬🇧 EN</button>
                                    <button type="button" class="pill-btn" data-value="ru" :class="{ active: isActive(settings.system.lang, 'ru') }" @click="setSystem({ lang: 'ru' })">🇷🇺 RU</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpLang" v-html="t('helpLang')"></span>
                        </div>
                        <div class="settings-row" data-visible-in="gabor" v-show="visibleIn('gabor')" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingLimit" style="color: #cbd5e1;">{{ t('lblSettingLimit') }}</span>
                                <div id="select-session-limit" class="pill-group">
                                    <button type="button" class="pill-btn" data-value="0" :class="{ active: isActive(gabor.sessionLimit, '0') }" @click="setGabor({ sessionLimit: 0 })" data-i18n="optLimitOff">{{ t('optLimitOff') }}</button>
                                    <button type="button" class="pill-btn" data-value="40" :class="{ active: isActive(gabor.sessionLimit, '40') }" @click="setGabor({ sessionLimit: 40 })">40</button>
                                    <button type="button" class="pill-btn" data-value="80" :class="{ active: isActive(gabor.sessionLimit, '80') }" @click="setGabor({ sessionLimit: 80 })">80</button>
                                    <button type="button" class="pill-btn" data-value="120" :class="{ active: isActive(gabor.sessionLimit, '120') }" @click="setGabor({ sessionLimit: 120 })">120</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSessionLimit" v-html="t('helpSessionLimit')"></span>
                        </div>
                        <div class="settings-row" data-visible-in="rds" v-show="visibleIn('rds')" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingLimit" style="color: #cbd5e1;">{{ t('lblSettingLimit') }}</span>
                                <div id="select-rds-session-limit" class="pill-group">
                                    <button type="button" class="pill-btn" data-value="0" :class="{ active: isActive(rds.sessionLimit, '0') }" @click="setRds({ sessionLimit: 0 })" data-i18n="optLimitOff">{{ t('optLimitOff') }}</button>
                                    <button type="button" class="pill-btn" data-value="15" :class="{ active: isActive(rds.sessionLimit, '15') }" @click="setRds({ sessionLimit: 15 })">15</button>
                                    <button type="button" class="pill-btn" data-value="30" :class="{ active: isActive(rds.sessionLimit, '30') }" @click="setRds({ sessionLimit: 30 })">30</button>
                                    <button type="button" class="pill-btn" data-value="45" :class="{ active: isActive(rds.sessionLimit, '45') }" @click="setRds({ sessionLimit: 45 })">45</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSessionLimit" v-html="t('helpSessionLimit')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.05); padding-bottom: 10px; margin-bottom: 14px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingTimerLimit" style="color: #cbd5e1;">{{ t('lblSettingTimerLimit') }}</span>
                                <div id="select-timer-limit" class="pill-group">
                                    <button type="button" class="pill-btn" data-value="0" :class="{ active: isActive(gabor.timerLimitMinutes, '0') }" @click="setGabor({ timerLimitMinutes: 0 })" data-i18n="optTimerOff">{{ t('optTimerOff') }}</button>
                                    <button type="button" class="pill-btn" data-value="5" :class="{ active: isActive(gabor.timerLimitMinutes, '5') }" @click="setGabor({ timerLimitMinutes: 5 })" data-i18n="optTimer5">{{ t('optTimer5') }}</button>
                                    <button type="button" class="pill-btn" data-value="10" :class="{ active: isActive(gabor.timerLimitMinutes, '10') }" @click="setGabor({ timerLimitMinutes: 10 })" data-i18n="optTimer10">{{ t('optTimer10') }}</button>
                                    <button type="button" class="pill-btn" data-value="15" :class="{ active: isActive(gabor.timerLimitMinutes, '15') }" @click="setGabor({ timerLimitMinutes: 15 })" data-i18n="optTimer15">{{ t('optTimer15') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpTimerLimit" v-html="t('helpTimerLimit')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingMonoAudio" style="color: #cbd5e1;">{{ t('lblSettingMonoAudio') }}</span>
                                <div id="select-mono-audio" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(settings.system.monoAudio, 'true') }" @click="setSystem({ monoAudio: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(settings.system.monoAudio, 'false') }" @click="setSystem({ monoAudio: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSettingMonoAudio" v-html="t('helpSettingMonoAudio')"></span>
                        </div>
                    </div>

                    <!-- Group: Gabor Therapeutic Area -->

                    <!-- Sub-section: Macro-Presets -->
                    <div id="row-preset-mode" class="settings-row-stack" data-visible-in="gabor" v-show="visibleIn('gabor')">
                        <span data-i18n="lblSettingPreset" style="font-size: 13px; font-weight: 700; color: #3b90ff; border-bottom: 1px solid rgba(255,255,255,0.05); padding-bottom: 4px;">{{ t('lblSettingPreset') }}</span>
                        <div id="select-preset-mode" class="preset-grid">
                            <div
                                class="preset-card"
                                data-value="occlusion"
                                :class="{ active: isActive(gabor.preset, 'occlusion') }"
                                tabindex="0"
                                role="button"
                                :aria-pressed="String(isActive(gabor.preset, 'occlusion'))"
                                @click="choosePreset('occlusion')"
                                @keydown="onPresetKey($event, 'occlusion')"
                            >
                                <span class="preset-card-title" data-i18n="lblCompactPresetOcclusion">{{ t('lblCompactPresetOcclusion') }}</span>
                                <span class="preset-card-desc" data-i18n="optPresetOcclusion">{{ t('optPresetOcclusion') }}</span>
                            </div>
                            <div
                                class="preset-card"
                                data-value="blitz"
                                :class="{ active: isActive(gabor.preset, 'blitz') }"
                                tabindex="0"
                                role="button"
                                :aria-pressed="String(isActive(gabor.preset, 'blitz'))"
                                @click="choosePreset('blitz')"
                                @keydown="onPresetKey($event, 'blitz')"
                            >
                                <span class="preset-card-title" data-i18n="lblCompactPresetBlitz">{{ t('lblCompactPresetBlitz') }}</span>
                                <span class="preset-card-desc" data-i18n="optPresetBlitz">{{ t('optPresetBlitz') }}</span>
                            </div>
                            <div
                                class="preset-card"
                                data-value="binocular"
                                :class="{ active: isActive(gabor.preset, 'binocular') }"
                                tabindex="0"
                                role="button"
                                :aria-pressed="String(isActive(gabor.preset, 'binocular'))"
                                @click="choosePreset('binocular')"
                                @keydown="onPresetKey($event, 'binocular')"
                            >
                                <span class="preset-card-title" data-i18n="lblCompactPresetBinocular">{{ t('lblCompactPresetBinocular') }}</span>
                                <span class="preset-card-desc" data-i18n="optPresetBinocular">{{ t('optPresetBinocular') }}</span>
                            </div>
                            <div
                                class="preset-card"
                                data-value="flicker"
                                :class="{ active: isActive(gabor.preset, 'flicker') }"
                                tabindex="0"
                                role="button"
                                :aria-pressed="String(isActive(gabor.preset, 'flicker'))"
                                @click="choosePreset('flicker')"
                                @keydown="onPresetKey($event, 'flicker')"
                            >
                                <span class="preset-card-title" data-i18n="lblCompactPresetFlicker">{{ t('lblCompactPresetFlicker') }}</span>
                                <span class="preset-card-desc" data-i18n="optPresetFlicker">{{ t('optPresetFlicker') }}</span>
                            </div>
                            <div
                                class="preset-card"
                                data-value="peripheral"
                                :class="{ active: isActive(gabor.preset, 'peripheral') }"
                                tabindex="0"
                                role="button"
                                :aria-pressed="String(isActive(gabor.preset, 'peripheral'))"
                                @click="choosePreset('peripheral')"
                                @keydown="onPresetKey($event, 'peripheral')"
                            >
                                <span class="preset-card-title" data-i18n="lblCompactPresetPeripheral">{{ t('lblCompactPresetPeripheral') }}</span>
                                <span class="preset-card-desc" data-i18n="optPresetPeripheral">{{ t('optPresetPeripheral') }}</span>
                            </div>
                            <div
                                class="preset-card"
                                data-value="custom"
                                :class="{ active: isActive(gabor.preset, 'custom') }"
                                tabindex="0"
                                role="button"
                                :aria-pressed="String(isActive(gabor.preset, 'custom'))"
                                @click="choosePreset('custom')"
                                @keydown="onPresetKey($event, 'custom')"
                            >
                                <span class="preset-card-title" data-i18n="lblCompactPresetCustom">{{ t('lblCompactPresetCustom') }}</span>
                                <span class="preset-card-desc" data-i18n="optPresetCustom">{{ t('optPresetCustom') }}</span>
                            </div>
                        </div>
                    </div>

                    <!-- Sub-section: Core Parameters -->
                    <div class="settings-group settings-group--dashed" data-visible-in="gabor" v-show="visibleIn('gabor')">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingStartLevel" style="color: #cbd5e1;">{{ t('lblSettingStartLevel') }}</span>
                                 <div id="select-start-level" class="pill-group u-max-w-50">
                                    <button type="button" class="pill-btn" data-value="1" :class="{ active: isActive(gabor.startLevel, '1') }" @click="setGabor({ startLevel: 1 })">1</button>
                                    <button type="button" class="pill-btn" data-value="2" :class="{ active: isActive(gabor.startLevel, '2') }" @click="setGabor({ startLevel: 2 })">2</button>
                                    <button type="button" class="pill-btn" data-value="3" :class="{ active: isActive(gabor.startLevel, '3') }" @click="setGabor({ startLevel: 3 })">3</button>
                                    <button type="button" class="pill-btn" data-value="4" :class="{ active: isActive(gabor.startLevel, '4') }" @click="setGabor({ startLevel: 4 })">4</button>
                                    <button type="button" class="pill-btn" data-value="5" :class="{ active: isActive(gabor.startLevel, '5') }" @click="setGabor({ startLevel: 5 })">5</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpStartLevel" v-html="t('helpStartLevel')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingAutonext" style="color: #cbd5e1;">{{ t('lblSettingAutonext') }}</span>
                                <div id="select-autonext" class="pill-group u-max-w-45">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.autoAdvance, 'true') }" @click="setGabor({ autoAdvance: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.autoAdvance, 'false') }" @click="setGabor({ autoAdvance: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpAutonext" v-html="t('helpAutonext')"></span>
                        </div>
                    </div>

                    <!-- Sub-section: Stimulation Parameters -->
                    <div class="accordion-header" id="accordion-header-2" tabindex="0" data-visible-in="gabor" v-show="visibleIn('gabor')" role="button" :aria-expanded="String(isAccordionOpen(2))" aria-controls="accordion-content-2" @click="toggleAccordion(2)" @keydown="onAccordionKey($event, 2)">
                        <span data-i18n="lblSettingGroup2">{{ t('lblSettingGroup2') }}</span>
                        <span class="accordion-arrow" :class="{ active: isAccordionOpen(2) }" id="accordion-arrow-2" aria-hidden="true">›</span>
                    </div>
                    <div class="accordion-content" :class="{ open: isAccordionOpen(2) }" id="accordion-content-2" data-visible-in="gabor" v-show="visibleIn('gabor')" role="region" aria-labelledby="accordion-header-2">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingFlash">{{ t('lblSettingFlash') }}</span>
                                <div id="select-flash-duration" class="pill-group" style="max-width: 65%;">
                                    <button type="button" class="pill-btn" data-value="adaptive" :class="{ active: isActive(gabor.flashDuration, 'adaptive') }" @click="setGabor({ flashDuration: 'adaptive' })" data-i18n="optFlashAdaptive">{{ t('optFlashAdaptive') }}</button>
                                    <button type="button" class="pill-btn" data-value="100" :class="{ active: isActive(gabor.flashDuration, '100') }" @click="setGabor({ flashDuration: '100' })">100</button>
                                    <button type="button" class="pill-btn" data-value="200" :class="{ active: isActive(gabor.flashDuration, '200') }" @click="setGabor({ flashDuration: '200' })">200</button>
                                    <button type="button" class="pill-btn" data-value="350" :class="{ active: isActive(gabor.flashDuration, '350') }" @click="setGabor({ flashDuration: '350' })">350</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpFlashDuration" v-html="t('helpFlashDuration')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingStageAdvance">{{ t('lblSettingStageAdvance') }}</span>
                                <div id="select-stage-advance" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.stageAdvance, 'true') }" @click="setGabor({ stageAdvance: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.stageAdvance, 'false') }" @click="setGabor({ stageAdvance: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpStageAdvance" v-html="t('helpStageAdvance')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingStatic">{{ t('lblSettingStatic') }}</span>
                                <div id="select-static" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.static, 'true') }" @click="setGabor({ static: true }, 'static')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.static, 'false') }" @click="setGabor({ static: false }, 'static')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpStatic" v-html="t('helpStatic')"></span>
                        </div>
                        <div class="settings-row" id="row-flicker" style="flex-direction: column; align-items: flex-start; gap: 4px;" :style="{ opacity: flickerRowEnabled ? '1' : '0.5' }">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingFlicker">{{ t('lblSettingFlicker') }}</span>
                                <div id="select-flicker" class="pill-group" style="max-width: 45%;" :style="{ pointerEvents: flickerRowEnabled ? 'auto' : 'none' }">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.flicker, 'true') }" :disabled="!flickerRowEnabled" @click="setGabor({ flicker: true }, 'flicker')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.flicker, 'false') }" :disabled="!flickerRowEnabled" @click="setGabor({ flicker: false }, 'flicker')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpFlicker" v-html="t('helpFlicker')"></span>
                        </div>
                    </div>

                    <!-- Sub-section: Spatial Configuration -->
                    <div class="accordion-header" id="accordion-header-3" tabindex="0" data-visible-in="gabor" v-show="visibleIn('gabor')" role="button" :aria-expanded="String(isAccordionOpen(3))" aria-controls="accordion-content-3" @click="toggleAccordion(3)" @keydown="onAccordionKey($event, 3)">
                        <span data-i18n="lblSettingGroup3">{{ t('lblSettingGroup3') }}</span>
                        <span class="accordion-arrow" :class="{ active: isAccordionOpen(3) }" id="accordion-arrow-3" aria-hidden="true">›</span>
                    </div>
                    <div class="accordion-content" :class="{ open: isAccordionOpen(3) }" id="accordion-content-3" data-visible-in="gabor" v-show="visibleIn('gabor')" role="region" aria-labelledby="accordion-header-3">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingPermanentCross">{{ t('lblSettingPermanentCross') }}</span>
                                <div id="select-permanent-cross" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.permanentCross, 'true') }" @click="setGabor({ permanentCross: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.permanentCross, 'false') }" @click="setGabor({ permanentCross: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpPermanentCross" v-html="t('helpPermanentCross')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingLowContrast">{{ t('lblSettingLowContrast') }}</span>
                                <div id="select-low-contrast" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.lowContrast, 'true') }" @click="setGabor({ lowContrast: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.lowContrast, 'false') }" @click="setGabor({ lowContrast: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpLowContrast" v-html="t('helpLowContrast')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingDynamicLevelDrift">{{ t('lblSettingDynamicLevelDrift') }}</span>
                                <div id="select-dynamic-level-drift" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.dynamicLevelDrift, 'true') }" @click="setGabor({ dynamicLevelDrift: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.dynamicLevelDrift, 'false') }" @click="setGabor({ dynamicLevelDrift: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpDynamicLevelDrift" v-html="t('helpDynamicLevelDrift')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingDensityVariance">{{ t('lblSettingDensityVariance') }}</span>
                                <div id="select-density-variance" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.densityVariance, 'true') }" @click="setGabor({ densityVariance: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.densityVariance, 'false') }" @click="setGabor({ densityVariance: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpDensityVariance" v-html="t('helpDensityVariance')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingShapeVariance">{{ t('lblSettingShapeVariance') }}</span>
                                <div id="select-shape-variance" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.shapeVariance, 'true') }" @click="setGabor({ shapeVariance: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.shapeVariance, 'false') }" @click="setGabor({ shapeVariance: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpShapeVariance" v-html="t('helpShapeVariance')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingPeripheral">{{ t('lblSettingPeripheral') }}</span>
                                <div id="select-peripheral" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.peripheral, 'true') }" @click="setGabor({ peripheral: true }, 'peripheral')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.peripheral, 'false') }" @click="setGabor({ peripheral: false }, 'peripheral')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpPeripheral" v-html="t('helpPeripheral')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingCrowding">{{ t('lblSettingCrowding') }}</span>
                                <div id="select-crowding" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.crowding.enabled, 'true') }" @click="setCrowding({ enabled: true }, 'crowding')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.crowding.enabled, 'false') }" @click="setCrowding({ enabled: false }, 'crowding')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpCrowding" v-html="t('helpCrowding')"></span>
                        </div>
                        <div class="settings-row" id="row-crowding-mode" style="flex-direction: column; align-items: flex-start; gap: 4px;" :style="{ opacity: gabor.crowding.enabled ? '1' : '0.5' }">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingCrowdingMode">{{ t('lblSettingCrowdingMode') }}</span>
                                <div id="select-crowding-mode" class="pill-group" style="max-width: 65%;" :style="{ pointerEvents: gabor.crowding.enabled ? 'auto' : 'none' }">
                                    <button type="button" class="pill-btn" data-value="vertical" :class="{ active: isActive(gabor.crowding.mode, 'vertical') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ mode: 'vertical' })" data-i18n="optCrowdingVertical">{{ t('optCrowdingVertical') }}</button>
                                    <button type="button" class="pill-btn" data-value="horizontal" :class="{ active: isActive(gabor.crowding.mode, 'horizontal') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ mode: 'horizontal' })" data-i18n="optCrowdingHorizontal">{{ t('optCrowdingHorizontal') }}</button>
                                    <button type="button" class="pill-btn" data-value="all" :class="{ active: isActive(gabor.crowding.mode, 'all') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ mode: 'all' })" data-i18n="optCrowdingAll">{{ t('optCrowdingAll') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpCrowdingMode" v-html="t('helpCrowdingMode')"></span>
                        </div>
                        <div class="settings-row" id="row-flanker-distance" style="flex-direction: column; align-items: flex-start; gap: 4px;" :style="{ opacity: gabor.crowding.enabled ? '1' : '0.5' }">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingFlankerDistance">{{ t('lblSettingFlankerDistance') }}</span>
                                <div id="select-flanker-distance" class="pill-group" style="max-width: 55%;" :style="{ pointerEvents: gabor.crowding.enabled ? 'auto' : 'none' }">
                                    <button type="button" class="pill-btn" data-value="2" :class="{ active: isActive(gabor.crowding.flankerDistance, '2') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ flankerDistance: 2 })" data-i18n="optFlankerDistanceClose">{{ t('optFlankerDistanceClose') }}</button>
                                    <button type="button" class="pill-btn" data-value="4" :class="{ active: isActive(gabor.crowding.flankerDistance, '4') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ flankerDistance: 4 })" data-i18n="optFlankerDistanceFar">{{ t('optFlankerDistanceFar') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpFlankerDistance" v-html="t('helpFlankerDistance')"></span>
                        </div>
                        <div class="settings-row" id="row-orthogonal" style="flex-direction: column; align-items: flex-start; gap: 4px;" :style="{ opacity: gabor.crowding.enabled ? '1' : '0.5' }">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingOrthogonal">{{ t('lblSettingOrthogonal') }}</span>
                                <div id="select-orthogonal-flankers" class="pill-group" style="max-width: 45%;" :style="{ pointerEvents: gabor.crowding.enabled ? 'auto' : 'none' }">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.crowding.orthogonal, 'true') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ orthogonal: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.crowding.orthogonal, 'false') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ orthogonal: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpOrthogonal" v-html="t('helpOrthogonal')"></span>
                        </div>
                        <div class="settings-row" id="row-dynamic" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;" :style="{ opacity: gabor.crowding.enabled ? '1' : '0.5' }">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingDynamic">{{ t('lblSettingDynamic') }}</span>
                                <div id="select-dynamic-flankers" class="pill-group" style="max-width: 45%;" :style="{ pointerEvents: gabor.crowding.enabled ? 'auto' : 'none' }">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(gabor.crowding.dynamic, 'true') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ dynamic: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(gabor.crowding.dynamic, 'false') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ dynamic: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpDynamic" v-html="t('helpDynamic')"></span>
                        </div>
                    </div>

                    <!-- Group: Synoptophore Therapeutic Area -->

                    <!-- Sub-section: Oculomotor Physics -->
                    <div class="settings-group settings-group--dashed" data-visible-in="synoptophore" v-show="visibleIn('synoptophore')">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingPullSpeed" style="color: #cbd5e1;">{{ t('lblSettingPullSpeed') }}</span>
                                <div id="select-pull-speed" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="1500" :class="{ active: isActive(settings.synop.pullSpeed, '1500') }" @click="setSynop({ pullSpeed: 1500 })" data-i18n="optPullSpeed15">{{ t('optPullSpeed15') }}</button>
                                    <button type="button" class="pill-btn" data-value="2500" :class="{ active: isActive(settings.synop.pullSpeed, '2500') }" @click="setSynop({ pullSpeed: 2500 })" data-i18n="optPullSpeed25">{{ t('optPullSpeed25') }}</button>
                                    <button type="button" class="pill-btn" data-value="4000" :class="{ active: isActive(settings.synop.pullSpeed, '4000') }" @click="setSynop({ pullSpeed: 4000 })" data-i18n="optPullSpeed40">{{ t('optPullSpeed40') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSynopPullSpeed" v-html="t('helpSynopPullSpeed')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingTargetType" style="color: #cbd5e1;">{{ t('lblSettingTargetType') }}</span>
                                <div id="select-target-type" class="pill-group" style="max-width: 50%;">
                                    <button type="button" class="pill-btn" data-value="ring-dot" :class="{ active: isActive(settings.synop.targetType, 'ring-dot') }" @click="setSynop({ targetType: 'ring-dot' })" data-i18n="optTargetRing">{{ t('optTargetRing') }}</button>
                                    <button type="button" class="pill-btn" data-value="cross-square" :class="{ active: isActive(settings.synop.targetType, 'cross-square') }" @click="setSynop({ targetType: 'cross-square' })" data-i18n="optTargetSquare">{{ t('optTargetSquare') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpTargetType" v-html="t('helpTargetType')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingTargetSize" style="color: #cbd5e1;">{{ t('lblSettingTargetSize') }}</span>
                                <div id="select-target-size" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="65" :class="{ active: isActive(settings.synop.targetSize, '65') }" @click="setSynop({ targetSize: 65 })" data-i18n="optSizeMacular">{{ t('optSizeMacular') }}</button>
                                    <button type="button" class="pill-btn" data-value="45" :class="{ active: isActive(settings.synop.targetSize, '45') }" @click="setSynop({ targetSize: 45 })" data-i18n="optSizeParamacular">{{ t('optSizeParamacular') }}</button>
                                    <button type="button" class="pill-btn" data-value="30" :class="{ active: isActive(settings.synop.targetSize, '30') }" @click="setSynop({ targetSize: 30 })" data-i18n="optSizeFoveal">{{ t('optSizeFoveal') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpTargetSize" v-html="t('helpTargetSize')"></span>
                        </div>
                    </div>

                    <!-- Sub-section: Sensory Support -->
                    <div class="accordion-header" id="accordion-header-5" tabindex="0" data-visible-in="synoptophore" v-show="visibleIn('synoptophore')" role="button" :aria-expanded="String(isAccordionOpen(5))" aria-controls="accordion-content-5" @click="toggleAccordion(5)" @keydown="onAccordionKey($event, 5)">
                        <span data-i18n="lblSettingGroup5">{{ t('lblSettingGroup5') }}</span>
                        <span class="accordion-arrow" :class="{ active: isAccordionOpen(5) }" id="accordion-arrow-5" aria-hidden="true">›</span>
                    </div>
                    <div class="accordion-content" :class="{ open: isAccordionOpen(5) }" id="accordion-content-5" data-visible-in="synoptophore" v-show="visibleIn('synoptophore')" role="region" aria-labelledby="accordion-header-5">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingSynopLazyGrid">{{ t('lblSettingSynopLazyGrid') }}</span>
                                <div id="select-synop-lazy-grid" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(settings.synop.lazyGrid, 'true') }" @click="setSynop({ lazyGrid: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(settings.synop.lazyGrid, 'false') }" @click="setSynop({ lazyGrid: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSynopLazyGrid" v-html="t('helpSynopLazyGrid')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingSynopStrongGrid">{{ t('lblSettingSynopStrongGrid') }}</span>
                                <div id="select-synop-strong-grid" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(settings.synop.strongGrid, 'true') }" @click="setSynop({ strongGrid: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(settings.synop.strongGrid, 'false') }" @click="setSynop({ strongGrid: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSynopStrongGrid" v-html="t('helpSynopStrongGrid')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingSynopFlicker">{{ t('lblSettingSynopFlicker') }}</span>
                                <div id="select-synop-flicker" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(settings.synop.flicker, 'true') }" @click="setSynop({ flicker: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(settings.synop.flicker, 'false') }" @click="setSynop({ flicker: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSynopFlicker" v-html="t('helpSynopFlicker')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingSynopLockY">{{ t('lblSettingSynopLockY') }}</span>
                                <div id="select-synop-lock-y" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(settings.synop.lockVertical, 'true') }" @click="setSynop({ lockVertical: true }, 'synopLockY')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(settings.synop.lockVertical, 'false') }" @click="setSynop({ lockVertical: false }, 'synopLockY')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSynopLockY" v-html="t('helpSynopLockY')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingSynopLockX">{{ t('lblSettingSynopLockX') }}</span>
                                <div id="select-synop-lock-x" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(settings.synop.lockHorizontal, 'true') }" @click="setSynop({ lockHorizontal: true }, 'synopLockX')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(settings.synop.lockHorizontal, 'false') }" @click="setSynop({ lockHorizontal: false }, 'synopLockX')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSynopLockX" v-html="t('helpSynopLockX')"></span>
                        </div>
                    </div>


                    <!-- Group: Stereogram Therapeutic Area -->

                    <!-- Sub-section: Depth Parameters -->
                    <div class="settings-group settings-group--dashed" data-visible-in="rds" v-show="visibleIn('rds')">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsStartDisparity" style="color: #cbd5e1;">{{ t('lblSettingRdsStartDisparity') }}</span>
                                <div id="select-rds-start-disparity" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="8" :class="{ active: isActive(rds.startDisparity, '8') }" @click="setRds({ startDisparity: 8 })">8px</button>
                                    <button type="button" class="pill-btn" data-value="6" :class="{ active: isActive(rds.startDisparity, '6') }" @click="setRds({ startDisparity: 6 })">6px</button>
                                    <button type="button" class="pill-btn" data-value="4" :class="{ active: isActive(rds.startDisparity, '4') }" @click="setRds({ startDisparity: 4 })">4px</button>
                                    <button type="button" class="pill-btn" data-value="2" :class="{ active: isActive(rds.startDisparity, '2') }" @click="setRds({ startDisparity: 2 })">2px</button>
                                    <button type="button" class="pill-btn" data-value="1" :class="{ active: isActive(rds.startDisparity, '1') }" @click="setRds({ startDisparity: 1 })">1px</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsStartDisparity" v-html="t('helpRdsStartDisparity')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsDotSize" style="color: #cbd5e1;">{{ t('lblSettingRdsDotSize') }}</span>
                                <div id="select-rds-dot-size" class="pill-group" style="max-width: 35%;">
                                    <button type="button" class="pill-btn" data-value="2" :class="{ active: isActive(rds.dotSize, '2') }" @click="setRds({ dotSize: 2 })" data-i18n="optRdsSizeSmall">{{ t('optRdsSizeSmall') }}</button>
                                    <button type="button" class="pill-btn" data-value="4" :class="{ active: isActive(rds.dotSize, '4') }" @click="setRds({ dotSize: 4 })" data-i18n="optRdsSizeMedium">{{ t('optRdsSizeMedium') }}</button>
                                    <button type="button" class="pill-btn" data-value="6" :class="{ active: isActive(rds.dotSize, '6') }" @click="setRds({ dotSize: 6 })" data-i18n="optRdsSizeLarge">{{ t('optRdsSizeLarge') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsDotSize" v-html="t('helpRdsDotSize')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsDensity" style="color: #cbd5e1;">{{ t('lblSettingRdsDensity') }}</span>
                                <div id="select-rds-density" class="pill-group" style="max-width: 40%;">
                                    <button type="button" class="pill-btn" data-value="0.35" :class="{ active: isActive(rds.density, '0.35') }" @click="setRds({ density: 0.35 })" data-i18n="optRdsDensityLow">{{ t('optRdsDensityLow') }}</button>
                                    <button type="button" class="pill-btn" data-value="0.5" :class="{ active: isActive(rds.density, '0.5') }" @click="setRds({ density: 0.5 })" data-i18n="optRdsDensityStandard">{{ t('optRdsDensityStandard') }}</button>
                                    <button type="button" class="pill-btn" data-value="0.65" :class="{ active: isActive(rds.density, '0.65') }" @click="setRds({ density: 0.65 })" data-i18n="optRdsDensityHigh">{{ t('optRdsDensityHigh') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsDensity" v-html="t('helpRdsDensity')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsAutonext" style="color: #cbd5e1;">{{ t('lblSettingRdsAutonext') }}</span>
                                <div id="select-rds-autonext" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(rds.autoAdvance, 'true') }" @click="setRds({ autoAdvance: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(rds.autoAdvance, 'false') }" @click="setRds({ autoAdvance: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsAutonext" v-html="t('helpRdsAutonext')"></span>
                        </div>
                    </div>

                    <!-- Sub-section: Dynamics & Pursuit -->
                    <div class="accordion-header" id="accordion-header-6" tabindex="0" data-visible-in="rds" v-show="visibleIn('rds')" role="button" :aria-expanded="String(isAccordionOpen(6))" aria-controls="accordion-content-6" @click="toggleAccordion(6)" @keydown="onAccordionKey($event, 6)">
                        <span data-i18n="lblSettingGroup6">{{ t('lblSettingGroup6') }}</span>
                        <span class="accordion-arrow" :class="{ active: isAccordionOpen(6) }" id="accordion-arrow-6" aria-hidden="true">›</span>
                    </div>
                    <div class="accordion-content" :class="{ open: isAccordionOpen(6) }" id="accordion-content-6" data-visible-in="rds" v-show="visibleIn('rds')" role="region" aria-labelledby="accordion-header-6">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsPermanentCross">{{ t('lblSettingRdsPermanentCross') }}</span>
                                <div id="select-rds-permanent-cross" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(rds.permanentCross, 'true') }" @click="setRds({ permanentCross: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(rds.permanentCross, 'false') }" @click="setRds({ permanentCross: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsPermanentCross" v-html="t('helpRdsPermanentCross')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsDynamic">{{ t('lblSettingRdsDynamic') }}</span>
                                <div id="select-rds-dynamic" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(rds.dynamic, 'true') }" @click="setRds({ dynamic: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(rds.dynamic, 'false') }" @click="setRds({ dynamic: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsDynamic" v-html="t('helpRdsDynamic')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsRandomizeVertical">{{ t('lblSettingRdsRandomizeVertical') }}</span>
                                <div id="select-rds-randomize-vertical" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(rds.randomizeVertical, 'true') }" @click="setRds({ randomizeVertical: true }, 'rdsRandomizeVertical')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(rds.randomizeVertical, 'false') }" @click="setRds({ randomizeVertical: false }, 'rdsRandomizeVertical')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsRandomizeVertical" v-html="t('helpRdsRandomizeVertical')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsFloating">{{ t('lblSettingRdsFloating') }}</span>
                                <div id="select-rds-floating" class="pill-group" style="max-width: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :class="{ active: isActive(rds.floating, 'true') }" @click="setRds({ floating: true }, 'rdsIsFloating')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :class="{ active: isActive(rds.floating, 'false') }" @click="setRds({ floating: false }, 'rdsIsFloating')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsFloating" v-html="t('helpRdsFloating')"></span>
                        </div>
                        <div class="settings-row" id="row-rds-floating-speed" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;" :style="{ opacity: rds.floating ? '1' : '0.5' }">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsFloatSpeed">{{ t('lblSettingRdsFloatSpeed') }}</span>
                                <div id="select-rds-float-speed" class="pill-group" style="max-width: 45%;" :style="{ pointerEvents: rds.floating ? 'auto' : 'none' }">
                                    <button type="button" class="pill-btn" data-value="slow" :class="{ active: isActive(rds.floatSpeed, 'slow') }" :disabled="!rds.floating" @click="setRds({ floatSpeed: 'slow' })" data-i18n="optRdsSpeedSlow">{{ t('optRdsSpeedSlow') }}</button>
                                    <button type="button" class="pill-btn" data-value="medium" :class="{ active: isActive(rds.floatSpeed, 'medium') }" :disabled="!rds.floating" @click="setRds({ floatSpeed: 'medium' })" data-i18n="optRdsSpeedMedium">{{ t('optRdsSpeedMedium') }}</button>
                                    <button type="button" class="pill-btn" data-value="fast" :class="{ active: isActive(rds.floatSpeed, 'fast') }" :disabled="!rds.floating" @click="setRds({ floatSpeed: 'fast' })" data-i18n="optRdsSpeedFast">{{ t('optRdsSpeedFast') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsFloatSpeed" v-html="t('helpRdsFloatSpeed')"></span>
                        </div>
                    </div>
                </div>
                <button type="button" id="btn-close-settings" class="close-btn" aria-label="Save and Close Settings" @click="session.closeOverlay()">OK</button>
            </div>
        </div>
</template>
