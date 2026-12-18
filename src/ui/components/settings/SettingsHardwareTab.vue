<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { pillActive, visibleInMode } from '../../settings/pills'
import { useSettingsEditor } from '../../settings/useSettingsEditor'

defineProps<{ hydrated: boolean; disabled: boolean; openAccordion: number | null }>()

const emit = defineEmits<{ (e: 'toggle', id: 4): void }>()

const session = useSession()
const { settings, mode, fusionTestActive } = session
const { t } = useI18n()
const { update, setGabor, setHardware } = useSettingsEditor()

const gabor = computed(() => settings.value.gabor)

/**
 * W3C a11y bridge of the reference build: Enter and Space activate the header.
 * A header dimmed by the reference (`pointer-events: none`) is a disabled control,
 * so it swallows the keyboard too — the click can never reach it.
 */
function onAccordionKey(event: KeyboardEvent, id: 4): void {
  if (event.key !== 'Enter' && event.key !== ' ') return
  const header = event.currentTarget as HTMLElement | null
  if (header?.style.pointerEvents === 'none') return
  event.preventDefault()
  emit('toggle', id)
}

/**
 * `main:src/controller/settings.ts → updateVisibilityPanels`: the calibration panel
 * is never removed, it is greyed out and inert while 3D glasses are not in play.
 * Synoptophore and stereogram always need dichoptic channels.
 */
const anaglyphPanelActive = computed(
  () => settings.value.hardware.anaglyph || mode.value === 'synoptophore' || mode.value === 'rds'
)

/** The strong-eye balancer reads the field of the module on screen. */
const strongPercent = computed(() =>
  Math.round(
    (mode.value === 'synoptophore'
      ? settings.value.synop.strongEyeContrastFactor
      : settings.value.hardware.strongEyeContrastFactor) * 100
  )
)

/** The calibrators do the same, like `main:syncStateFromUI` did. */
const calibrators = computed(() =>
  mode.value === 'synoptophore' ? settings.value.hardware.synopCalibrators : settings.value.hardware.calibrators
)

/**
 * `main:src/controller/settings.ts:207-222`: the Gabor engine maps the channels to a
 * phase factor, so a channel below the 127 midpoint would go negative. The sheet
 * therefore floors the Gabor sliders at 127 (`min` and the setters) while the
 * synoptophore keeps the full 0–255 range. RDS shares the Gabor fields, so it uses
 * the same floor.
 */
const calibratorMin = computed(() => (mode.value === 'synoptophore' ? 0 : 127))

/**
 * The RDS stereogram is binocularly symmetric, so the lazy-eye side does not
 * change its field; showing that pill in the normal RDS sheet would be a dead
 * control. Keep the row hidden there, but show it during the L/R calibration test
 * (also when started from RDS) because the card does attenuate by lazy eye.
 * Gabor and Synoptophore leave `display` untouched so calibration-mode CSS keeps
 * governing those layouts.
 */
const lazySideDisplay = computed(() => {
  if (mode.value !== 'rds') return undefined
  return fusionTestActive.value ? 'flex' : 'none'
})

/** `main:updateCalibrationLabels`: the anchors are relative to the 127 midpoint. */
function signedCalibration(value: number): string {
  return (value - 127 > 0 ? '+' : '') + (value - 127)
}

/** `main:updateSliderTrackGradient`: the filled part of the track, min-aware. */
function trackPercent(value: number, min: number, max: number): string {
  const ratio = max === min ? 0 : (value - min) / (max - min)
  return `${ratio * 100}%`
}

function onStrongPercentInput(event: Event): void {
  const raw = (event.target as HTMLInputElement).value
  const percent = Math.max(10, Math.min(100, Math.round(Number(raw))))
  const factor = percent / 100
  if (mode.value === 'synoptophore') {
    update({ ...settings.value, synop: { ...settings.value.synop, strongEyeContrastFactor: factor } })
    return
  }
  update({ ...settings.value, hardware: { ...settings.value.hardware, strongEyeContrastFactor: factor } })
}

function setCalibrator(channel: 'r' | 'g' | 'b', event: Event): void {
  const value = Math.max(calibratorMin.value, Math.min(255, Math.round(Number((event.target as HTMLInputElement).value))))
  const target = mode.value === 'synoptophore' ? 'synopCalibrators' : 'calibrators'
  update({
    ...settings.value,
    hardware: {
      ...settings.value.hardware,
      [target]: { ...settings.value.hardware[target], [channel]: value },
    },
  })
}

/**
 * `.nudge-btn` of `main:bindSettingsInteractions`: one step on press, then a 350 ms
 * hold delay before a 45 ms repeat, clamped by the slider's own bounds. The legacy
 * contract dispatches a bubbling `input` event, so the update flows through the
 * same handler as a manual drag.
 */
interface NudgeTimers {
  timeout: number
  interval: number | null
}

const nudgeTimers = new Map<HTMLElement, NudgeTimers>()

function clearNudgeTimers(button: HTMLElement): void {
  const timers = nudgeTimers.get(button)
  if (!timers) return
  window.clearTimeout(timers.timeout)
  if (timers.interval !== null) window.clearInterval(timers.interval)
  nudgeTimers.delete(button)
}

function performNudge(button: HTMLElement, sound = true): void {
  const targetId = button.dataset.nudgeTarget
  if (!targetId) return
  const slider = document.getElementById(targetId) as HTMLInputElement | null
  if (!slider) return
  const step = parseInt(button.dataset.nudgeStep ?? '1', 10) || 1
  const dir = parseInt(button.dataset.nudgeDir ?? '1', 10) || 1
  const min = parseInt(slider.min, 10) || 0
  const max = parseInt(slider.max, 10) || 255
  const current = parseInt(slider.value, 10) || 0
  const next = Math.max(min, Math.min(max, current + dir * step))
  // A nudge that hits the bound is not an action; it stays silent like a press that
  // the machine refuses.
  if (next === current) return
  slider.value = next.toString()
  slider.dispatchEvent(new Event('input', { bubbles: true }))
  // Only the first step of a hold clicks: the 45 ms repeat would turn into a buzz.
  if (sound) session.uiSound('click')
}

function onNudgePointerDown(event: PointerEvent): void {
  event.preventDefault()
  const button = event.currentTarget as HTMLElement
  clearNudgeTimers(button)
  performNudge(button)
  const timers: NudgeTimers = {
    timeout: window.setTimeout(() => {
      timers.interval = window.setInterval(() => performNudge(button, false), 45)
    }, 350),
    interval: null,
  }
  nudgeTimers.set(button, timers)
}

function onNudgeRelease(event: PointerEvent): void {
  clearNudgeTimers(event.currentTarget as HTMLElement)
}

function onNudgeKey(event: KeyboardEvent): void {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  performNudge(event.currentTarget as HTMLElement)
}

/** The timers belong to the buttons: a map left behind would write to a detached slider. */
onBeforeUnmount(() => {
  for (const button of [...nudgeTimers.keys()]) clearNudgeTimers(button)
})
</script>

<template>
                    <!-- Group: Hardware & Calibration -->
                    <!-- The header is a literal, not a `SettingsAccordionSection`: it has no `data-visible-in`
                         and takes `tabindex`/`style` from the disabled state, and `12-calibration.css`
                         reaches `#accordion-content-4` by position. -->
                    <div class="accordion-header" id="accordion-header-4" :tabindex="disabled ? -1 : 0" role="button" :aria-expanded="String(openAccordion === 4)" aria-controls="accordion-content-4" :style="{ opacity: disabled ? '0.35' : '1', pointerEvents: disabled ? 'none' : 'auto' }" @click="emit('toggle', 4)" @keydown="onAccordionKey($event, 4)">
                        <span data-i18n="lblSettingGroup4">{{ t('lblSettingGroup4') }}</span>
                        <span class="accordion-arrow" :class="{ active: openAccordion === 4 }" id="accordion-arrow-4" aria-hidden="true">›</span>
                    </div>
                    <div class="accordion-content" :class="{ open: openAccordion === 4 }" id="accordion-content-4" role="region" aria-labelledby="accordion-header-4">
                        <div class="settings-row" id="row-anaglyph-toggle" data-visible-in="gabor" v-show="visibleInMode(mode, 'gabor')" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingAnaglyph">{{ t('lblSettingAnaglyph') }}</span>
                                <div id="select-anaglyph" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, settings.hardware.anaglyph, 'true'))" :class="{ active: pillActive(hydrated, settings.hardware.anaglyph, 'true') }" @click="setHardware({ anaglyph: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, settings.hardware.anaglyph, 'false'))" :class="{ active: pillActive(hydrated, settings.hardware.anaglyph, 'false') }" @click="setHardware({ anaglyph: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpAnaglyph" id="help-anaglyph" v-html="t('helpAnaglyph')"></span>
                        </div>

                        <!-- TS Reactivity Link: anaglyph-settings-panel state is controlled by SettingsController -->
                        <div id="anaglyph-settings-panel" class="calibration-panel" :style="{ opacity: anaglyphPanelActive ? '1' : '0.4' }">
                            <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                                <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                    <span class="settings-label" data-i18n="lblSettingRedSide" style="color: #cbd5e1;">{{ t('lblSettingRedSide') }}</span>
                                    <div id="select-red-side" class="pill-group" :style="{ pointerEvents: anaglyphPanelActive ? 'auto' : 'none' }">
                                        <button type="button" class="pill-btn" data-value="left" :aria-pressed="String(pillActive(hydrated, settings.hardware.redEyeSide, 'left'))" :class="{ active: pillActive(hydrated, settings.hardware.redEyeSide, 'left') }" :disabled="!anaglyphPanelActive" @click="setHardware({ redEyeSide: 'left' })" data-i18n="optSideLeft">{{ t('optSideLeft') }}</button>
                                        <button type="button" class="pill-btn" data-value="right" :aria-pressed="String(pillActive(hydrated, settings.hardware.redEyeSide, 'right'))" :class="{ active: pillActive(hydrated, settings.hardware.redEyeSide, 'right') }" :disabled="!anaglyphPanelActive" @click="setHardware({ redEyeSide: 'right' })" data-i18n="optSideRight">{{ t('optSideRight') }}</button>
                                    </div>
                                </div>
                            </div>
                            <div class="settings-row" :style="{ display: lazySideDisplay }" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                                <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                    <span class="settings-label" data-i18n="lblSettingLazySide" style="color: #cbd5e1;">{{ t('lblSettingLazySide') }}</span>
                                    <div id="select-lazy-side" class="pill-group" :style="{ pointerEvents: anaglyphPanelActive ? 'auto' : 'none' }">
                                        <button type="button" class="pill-btn" data-value="left" :aria-pressed="String(pillActive(hydrated, settings.hardware.lazyEyeSide, 'left'))" :class="{ active: pillActive(hydrated, settings.hardware.lazyEyeSide, 'left') }" :disabled="!anaglyphPanelActive" @click="setHardware({ lazyEyeSide: 'left' })" data-i18n="optSideLeft">{{ t('optSideLeft') }}</button>
                                        <button type="button" class="pill-btn" data-value="right" :aria-pressed="String(pillActive(hydrated, settings.hardware.lazyEyeSide, 'right'))" :class="{ active: pillActive(hydrated, settings.hardware.lazyEyeSide, 'right') }" :disabled="!anaglyphPanelActive" @click="setHardware({ lazyEyeSide: 'right' })" data-i18n="optSideRight">{{ t('optSideRight') }}</button>
                                    </div>
                                </div>
                            </div>
                            <div class="settings-row" id="row-strong-attenuation" data-visible-in="gabor,synoptophore" v-show="visibleInMode(mode, 'gabor,synoptophore')" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                                <div style="display: flex; justify-content: space-between; width: 100%;">
                                    <label data-i18n="lblSettingStrongAttenuation" for="range-strong-attenuation">{{ t('lblSettingStrongAttenuation') }}</label>
                                    <span id="val-strong-attenuation" style="color: var(--color-accent-text); font-weight: bold;" aria-hidden="true">{{ strongPercent }}%</span>
                                </div>
                                <!--
                                    Optical centring of the nudge glyphs (user-reported, measured):
                                    `.nudge-btn` (11-sliders.css, frozen legacy layer) centres a
                                    23 px line box in a 32 px circle, but Overpass draws `+` and `−`
                                    on the mathematical axis, so the ink centre sits 1.25 px above the
                                    circle centre (32/32 buttons at DPR 1 and 2, calibration sheet and
                                    settings sheet). The UA padding-top is 1 px; 3.5 px moves the line
                                    box down by 2.5/2 = 1.25 px, which puts the ink centre on the circle
                                    centre. Do NOT "clean this up" into the stylesheet: the CSS layers
                                    are byte-frozen for parity (npm run audit:css), and the nudge is an
                                    inline style so the parity DOM gate (tag/id/class/data only) still
                                    matches the reference. Chromium snaps text baselines to whole CSS
                                    px, so the renderer lands within 0.45 px of dead centre. -->
                                <div class="slider-row" style="display: flex; align-items: center; width: 100%; gap: 8px;">
                                    <button type="button" class="nudge-btn" data-nudge-target="range-strong-attenuation" data-nudge-step="5" data-nudge-dir="-1" aria-label="Decrease attenuation" :disabled="!anaglyphPanelActive" @pointerdown="onNudgePointerDown" @pointerup="onNudgeRelease" @pointerleave="onNudgeRelease" @pointercancel="onNudgeRelease" @keydown="onNudgeKey" style="padding-top: 3.5px">−</button>
                                    <input type="range" id="range-strong-attenuation" min="10" max="100" step="5" :value="strongPercent" :style="{ flex: 1, accentColor: '#007aff', cursor: 'pointer', marginTop: '6px', '--percent': trackPercent(strongPercent, 10, 100) }" :disabled="!anaglyphPanelActive" @input="onStrongPercentInput">
                                    <button type="button" class="nudge-btn" data-nudge-target="range-strong-attenuation" data-nudge-step="5" data-nudge-dir="1" aria-label="Increase attenuation" :disabled="!anaglyphPanelActive" @pointerdown="onNudgePointerDown" @pointerup="onNudgeRelease" @pointerleave="onNudgeRelease" @pointercancel="onNudgeRelease" @keydown="onNudgeKey" style="padding-top: 3.5px">+</button>
                                </div>
                                <span class="settings-help" data-i18n-html="helpStrongAttenuation" v-html="t('helpStrongAttenuation')"></span>
                            </div>
                            <div class="settings-row" id="row-fusion-lock" data-visible-in="gabor" v-show="visibleInMode(mode, 'gabor')" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                                <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                    <span class="settings-label" data-i18n="lblSettingFusionLock">{{ t('lblSettingFusionLock') }}</span>
                                    <div id="select-fusion-lock" class="pill-group" style="--pill-group-max: 45%;" :style="{ pointerEvents: anaglyphPanelActive ? 'auto' : 'none' }">
                                        <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.fusionLock, 'true'))" :class="{ active: pillActive(hydrated, gabor.fusionLock, 'true') }" :disabled="!anaglyphPanelActive" @click="setGabor({ fusionLock: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                        <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.fusionLock, 'false'))" :class="{ active: pillActive(hydrated, gabor.fusionLock, 'false') }" :disabled="!anaglyphPanelActive" @click="setGabor({ fusionLock: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                    </div>
                                </div>
                                <span class="settings-help" data-i18n-html="helpFusionLock" id="help-fusion-lock" v-html="t('helpFusionLock')"></span>
                            </div>
                            <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 8px;">
                                <div style="display: flex; justify-content: space-between; width: 100%; align-items: center;">
                                    <span data-i18n-html="lblSettingLeftColor" style="font-size: 13px; font-weight: 500;" v-html="t('lblSettingLeftColor')"></span>
                                    <span id="val-calib-r" style="color: var(--color-danger-text); font-weight: bold; font-size: 13px;" aria-hidden="true">{{ signedCalibration(calibrators.r) }}</span>
                                </div>
                                <div class="slider-row">
                                        <span style="width: 12px; font-size: 11px; font-weight: bold; color: var(--color-danger-text);" aria-hidden="true">R</span>
                                        <button type="button" class="nudge-btn" data-nudge-target="slider-left-r" data-nudge-step="1" data-nudge-dir="-1" aria-label="Decrease Red Amplitude" :disabled="!anaglyphPanelActive" @pointerdown="onNudgePointerDown" @pointerup="onNudgeRelease" @pointerleave="onNudgeRelease" @pointercancel="onNudgeRelease" @keydown="onNudgeKey" style="padding-top: 3.5px">−</button>
                                        <input type="range" id="slider-left-r" :min="calibratorMin" max="255" :value="calibrators.r" :style="{ '--slider-thumb-color': '#ef4444', flex: 1, height: '4px', cursor: 'pointer', '--percent': trackPercent(calibrators.r, calibratorMin, 255) }" :disabled="!anaglyphPanelActive" @input="setCalibrator('r', $event)">
                                        <button type="button" class="nudge-btn" data-nudge-target="slider-left-r" data-nudge-step="1" data-nudge-dir="1" aria-label="Increase Red Amplitude" :disabled="!anaglyphPanelActive" @pointerdown="onNudgePointerDown" @pointerup="onNudgeRelease" @pointerleave="onNudgeRelease" @pointercancel="onNudgeRelease" @keydown="onNudgeKey" style="padding-top: 3.5px">+</button>
                                </div>
                            </div>
                            <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 8px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <div style="display: flex; justify-content: space-between; width: 100%; align-items: center;">
                                    <span data-i18n-html="lblSettingRightColor" style="font-size: 13px; font-weight: 500;" v-html="t('lblSettingRightColor')"></span>
                                    <div style="display: flex; gap: 8px; font-size: 13px; font-weight: bold;" aria-hidden="true">
                                        <span style="color: #22c55e;">G: <span id="val-calib-g">{{ signedCalibration(calibrators.g) }}</span></span>
                                        <span style="color: var(--color-accent-text);">B: <span id="val-calib-b">{{ signedCalibration(calibrators.b) }}</span></span>
                                    </div>
                                </div>
                                <div style="width: 100%; display: flex; flex-direction: column; gap: 6px;">
                                    <div class="slider-row">
                                        <span style="width: 12px; font-size: 11px; font-weight: bold; color: #22c55e;" aria-hidden="true">G</span>
                                        <button type="button" class="nudge-btn" data-nudge-target="slider-right-g" data-nudge-step="1" data-nudge-dir="-1" aria-label="Decrease Green Amplitude" :disabled="!anaglyphPanelActive" @pointerdown="onNudgePointerDown" @pointerup="onNudgeRelease" @pointerleave="onNudgeRelease" @pointercancel="onNudgeRelease" @keydown="onNudgeKey" style="padding-top: 3.5px">−</button>
                                        <input type="range" id="slider-right-g" :min="calibratorMin" max="255" :value="calibrators.g" :style="{ '--slider-thumb-color': '#22c55e', flex: 1, height: '4px', cursor: 'pointer', '--percent': trackPercent(calibrators.g, calibratorMin, 255) }" :disabled="!anaglyphPanelActive" @input="setCalibrator('g', $event)">
                                        <button type="button" class="nudge-btn" data-nudge-target="slider-right-g" data-nudge-step="1" data-nudge-dir="1" aria-label="Increase Green Amplitude" :disabled="!anaglyphPanelActive" @pointerdown="onNudgePointerDown" @pointerup="onNudgeRelease" @pointerleave="onNudgeRelease" @pointercancel="onNudgeRelease" @keydown="onNudgeKey" style="padding-top: 3.5px">+</button>
                                    </div>
                                    <div class="slider-row">
                                        <span style="width: 12px; font-size: 11px; font-weight: bold; color: var(--color-accent-text);" aria-hidden="true">B</span>
                                        <button type="button" class="nudge-btn" data-nudge-target="slider-right-b" data-nudge-step="1" data-nudge-dir="-1" aria-label="Decrease Blue Amplitude" :disabled="!anaglyphPanelActive" @pointerdown="onNudgePointerDown" @pointerup="onNudgeRelease" @pointerleave="onNudgeRelease" @pointercancel="onNudgeRelease" @keydown="onNudgeKey" style="padding-top: 3.5px">−</button>
                                        <input type="range" id="slider-right-b" :min="calibratorMin" max="255" :value="calibrators.b" :style="{ '--slider-thumb-color': '#3b82f6', flex: 1, height: '4px', cursor: 'pointer', '--percent': trackPercent(calibrators.b, calibratorMin, 255) }" :disabled="!anaglyphPanelActive" @input="setCalibrator('b', $event)">
                                        <button type="button" class="nudge-btn" data-nudge-target="slider-right-b" data-nudge-step="1" data-nudge-dir="1" aria-label="Increase Blue Amplitude" :disabled="!anaglyphPanelActive" @pointerdown="onNudgePointerDown" @pointerup="onNudgeRelease" @pointerleave="onNudgeRelease" @pointercancel="onNudgeRelease" @keydown="onNudgeKey" style="padding-top: 3.5px">+</button>
                                    </div>
                                </div>
                            </div>
                            <button type="button" id="btn-fusion-test" class="close-btn" :class="{ active: fusionTestActive }" data-i18n="btnFusionTestLabel" :disabled="!anaglyphPanelActive" @click="session.toggleFusionTest()">{{ t('btnFusionTestLabel') }}</button>
                        </div>
                    </div>
</template>
