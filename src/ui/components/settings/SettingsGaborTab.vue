<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { applyPreset } from '../../../core/settings/presets'
import type { GaborPreset } from '../../../core/types/clinical'
import { pillActive, presetActive, visibleInMode } from '../../settings/pills'
import { useSettingsEditor } from '../../settings/useSettingsEditor'
import SettingsAccordionSection from './SettingsAccordionSection.vue'

defineProps<{ hydrated: boolean; openAccordion: number | null }>()

const emit = defineEmits<{ (e: 'toggle', id: 2 | 3): void }>()

const { settings, mode } = useSession()
const { t } = useI18n()
const { update, setGabor, setCrowding } = useSettingsEditor()

const gabor = computed(() => settings.value.gabor)

/**
 * `main:src/controller/settings.ts → updateVisibilityPanels` dims the 10 Hz flicker
 * row until the stimulus is pinned, because flicker without a static patch is a
 * timing conflict.
 */
const flickerRowEnabled = computed(() => gabor.value.static)

/** Preset cards are buttons by role, so Enter and Space must apply them. */
function onPresetKey(event: KeyboardEvent, preset: GaborPreset): void {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  choosePreset(preset)
}

/** `main:src/controller/settings.ts:404`: an already active card is inert. */
function choosePreset(preset: GaborPreset): void {
  if (settings.value.gabor.preset === preset) return
  update(applyPreset(settings.value, preset), { newBlock: true })
}
</script>

<template>
                    <!-- Sub-section: Macro-Presets -->
                    <div id="row-preset-mode" class="settings-row-stack" data-visible-in="gabor" v-show="visibleInMode(mode, 'gabor')">
                        <span data-i18n="lblSettingPreset" style="font-size: 13px; font-weight: 700; color: var(--color-accent-text); border-bottom: 1px solid rgba(255,255,255,0.05); padding-bottom: 4px;">{{ t('lblSettingPreset') }}</span>
                        <div id="select-preset-mode" class="preset-grid">
                            <div
                                class="preset-card"
                                data-value="occlusion"
                                :class="{ active: presetActive(hydrated, settings.gabor.preset, 'occlusion') }"
                                tabindex="0"
                                role="button"
                                :aria-pressed="String(presetActive(hydrated, settings.gabor.preset, 'occlusion'))"
                                @click="choosePreset('occlusion')"
                                @keydown="onPresetKey($event, 'occlusion')"
                            >
                                <span class="preset-card-title" data-i18n="lblCompactPresetOcclusion">{{ t('lblCompactPresetOcclusion') }}</span>
                                <span class="preset-card-desc" data-i18n="optPresetOcclusion">{{ t('optPresetOcclusion') }}</span>
                            </div>
                            <div
                                class="preset-card"
                                data-value="blitz"
                                :class="{ active: presetActive(hydrated, settings.gabor.preset, 'blitz') }"
                                tabindex="0"
                                role="button"
                                :aria-pressed="String(presetActive(hydrated, settings.gabor.preset, 'blitz'))"
                                @click="choosePreset('blitz')"
                                @keydown="onPresetKey($event, 'blitz')"
                            >
                                <span class="preset-card-title" data-i18n="lblCompactPresetBlitz">{{ t('lblCompactPresetBlitz') }}</span>
                                <span class="preset-card-desc" data-i18n="optPresetBlitz">{{ t('optPresetBlitz') }}</span>
                            </div>
                            <div
                                class="preset-card"
                                data-value="binocular"
                                :class="{ active: presetActive(hydrated, settings.gabor.preset, 'binocular') }"
                                tabindex="0"
                                role="button"
                                :aria-pressed="String(presetActive(hydrated, settings.gabor.preset, 'binocular'))"
                                @click="choosePreset('binocular')"
                                @keydown="onPresetKey($event, 'binocular')"
                            >
                                <span class="preset-card-title" data-i18n="lblCompactPresetBinocular">{{ t('lblCompactPresetBinocular') }}</span>
                                <span class="preset-card-desc" data-i18n="optPresetBinocular">{{ t('optPresetBinocular') }}</span>
                            </div>
                            <div
                                class="preset-card"
                                data-value="flicker"
                                :class="{ active: presetActive(hydrated, settings.gabor.preset, 'flicker') }"
                                tabindex="0"
                                role="button"
                                :aria-pressed="String(presetActive(hydrated, settings.gabor.preset, 'flicker'))"
                                @click="choosePreset('flicker')"
                                @keydown="onPresetKey($event, 'flicker')"
                            >
                                <span class="preset-card-title" data-i18n="lblCompactPresetFlicker">{{ t('lblCompactPresetFlicker') }}</span>
                                <span class="preset-card-desc" data-i18n="optPresetFlicker">{{ t('optPresetFlicker') }}</span>
                            </div>
                            <div
                                class="preset-card"
                                data-value="peripheral"
                                :class="{ active: presetActive(hydrated, settings.gabor.preset, 'peripheral') }"
                                tabindex="0"
                                role="button"
                                :aria-pressed="String(presetActive(hydrated, settings.gabor.preset, 'peripheral'))"
                                @click="choosePreset('peripheral')"
                                @keydown="onPresetKey($event, 'peripheral')"
                            >
                                <span class="preset-card-title" data-i18n="lblCompactPresetPeripheral">{{ t('lblCompactPresetPeripheral') }}</span>
                                <span class="preset-card-desc" data-i18n="optPresetPeripheral">{{ t('optPresetPeripheral') }}</span>
                            </div>
                            <div
                                class="preset-card"
                                data-value="custom"
                                :class="{ active: presetActive(hydrated, settings.gabor.preset, 'custom') }"
                                tabindex="0"
                                role="button"
                                :aria-pressed="String(presetActive(hydrated, settings.gabor.preset, 'custom'))"
                                @click="choosePreset('custom')"
                                @keydown="onPresetKey($event, 'custom')"
                            >
                                <span class="preset-card-title" data-i18n="lblCompactPresetCustom">{{ t('lblCompactPresetCustom') }}</span>
                                <span class="preset-card-desc" data-i18n="optPresetCustom">{{ t('optPresetCustom') }}</span>
                            </div>
                        </div>
                    </div>

                    <!-- Sub-section: Core Parameters -->
                    <div class="settings-group settings-group--dashed" data-visible-in="gabor" v-show="visibleInMode(mode, 'gabor')">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingStartLevel" style="color: #cbd5e1;">{{ t('lblSettingStartLevel') }}</span>
                                 <div id="select-start-level" class="pill-group u-max-w-50">
                                    <button type="button" class="pill-btn" data-value="1" :aria-pressed="String(pillActive(hydrated, gabor.startLevel, '1'))" :class="{ active: pillActive(hydrated, gabor.startLevel, '1') }" @click="setGabor({ startLevel: 1 })">1</button>
                                    <button type="button" class="pill-btn" data-value="2" :aria-pressed="String(pillActive(hydrated, gabor.startLevel, '2'))" :class="{ active: pillActive(hydrated, gabor.startLevel, '2') }" @click="setGabor({ startLevel: 2 })">2</button>
                                    <button type="button" class="pill-btn" data-value="3" :aria-pressed="String(pillActive(hydrated, gabor.startLevel, '3'))" :class="{ active: pillActive(hydrated, gabor.startLevel, '3') }" @click="setGabor({ startLevel: 3 })">3</button>
                                    <button type="button" class="pill-btn" data-value="4" :aria-pressed="String(pillActive(hydrated, gabor.startLevel, '4'))" :class="{ active: pillActive(hydrated, gabor.startLevel, '4') }" @click="setGabor({ startLevel: 4 })">4</button>
                                    <button type="button" class="pill-btn" data-value="5" :aria-pressed="String(pillActive(hydrated, gabor.startLevel, '5'))" :class="{ active: pillActive(hydrated, gabor.startLevel, '5') }" @click="setGabor({ startLevel: 5 })">5</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpStartLevel" v-html="t('helpStartLevel')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingAutonext" style="color: #cbd5e1;">{{ t('lblSettingAutonext') }}</span>
                                <div id="select-autonext" class="pill-group u-max-w-45">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.autoAdvance, 'true'))" :class="{ active: pillActive(hydrated, gabor.autoAdvance, 'true') }" @click="setGabor({ autoAdvance: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.autoAdvance, 'false'))" :class="{ active: pillActive(hydrated, gabor.autoAdvance, 'false') }" @click="setGabor({ autoAdvance: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpAutonext" v-html="t('helpAutonext')"></span>
                        </div>
                    </div>

                    <!-- Sub-section: Stimulation Parameters -->
                    <SettingsAccordionSection :id="2" header-key="lblSettingGroup2" :open="openAccordion === 2" visible-in="gabor" @toggle="emit('toggle', 2)">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingFlash">{{ t('lblSettingFlash') }}</span>
                                <div id="select-flash-duration" class="pill-group" style="--pill-group-max: 65%;">
                                    <button type="button" class="pill-btn" data-value="adaptive" :aria-pressed="String(pillActive(hydrated, gabor.flashDuration, 'adaptive'))" :class="{ active: pillActive(hydrated, gabor.flashDuration, 'adaptive') }" @click="setGabor({ flashDuration: 'adaptive' })" data-i18n="optFlashAdaptive">{{ t('optFlashAdaptive') }}</button>
                                    <button type="button" class="pill-btn" data-value="100" :aria-pressed="String(pillActive(hydrated, gabor.flashDuration, '100'))" :class="{ active: pillActive(hydrated, gabor.flashDuration, '100') }" @click="setGabor({ flashDuration: '100' })">100</button>
                                    <button type="button" class="pill-btn" data-value="200" :aria-pressed="String(pillActive(hydrated, gabor.flashDuration, '200'))" :class="{ active: pillActive(hydrated, gabor.flashDuration, '200') }" @click="setGabor({ flashDuration: '200' })">200</button>
                                    <button type="button" class="pill-btn" data-value="350" :aria-pressed="String(pillActive(hydrated, gabor.flashDuration, '350'))" :class="{ active: pillActive(hydrated, gabor.flashDuration, '350') }" @click="setGabor({ flashDuration: '350' })">350</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpFlashDuration" v-html="t('helpFlashDuration')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingStageAdvance">{{ t('lblSettingStageAdvance') }}</span>
                                <div id="select-stage-advance" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.stageAdvance, 'true'))" :class="{ active: pillActive(hydrated, gabor.stageAdvance, 'true') }" @click="setGabor({ stageAdvance: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.stageAdvance, 'false'))" :class="{ active: pillActive(hydrated, gabor.stageAdvance, 'false') }" @click="setGabor({ stageAdvance: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpStageAdvance" v-html="t('helpStageAdvance')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingStatic">{{ t('lblSettingStatic') }}</span>
                                <div id="select-static" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.static, 'true'))" :class="{ active: pillActive(hydrated, gabor.static, 'true') }" @click="setGabor({ static: true }, 'static')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.static, 'false'))" :class="{ active: pillActive(hydrated, gabor.static, 'false') }" @click="setGabor({ static: false }, 'static')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpStatic" v-html="t('helpStatic')"></span>
                        </div>
                        <div class="settings-row" id="row-flicker" style="flex-direction: column; align-items: flex-start; gap: 4px;" :style="{ opacity: flickerRowEnabled ? '1' : '0.5' }">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingFlicker">{{ t('lblSettingFlicker') }}</span>
                                <div id="select-flicker" class="pill-group" style="--pill-group-max: 45%;" :style="{ pointerEvents: flickerRowEnabled ? 'auto' : 'none' }">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.flicker, 'true'))" :class="{ active: pillActive(hydrated, gabor.flicker, 'true') }" :disabled="!flickerRowEnabled" @click="setGabor({ flicker: true }, 'flicker')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.flicker, 'false'))" :class="{ active: pillActive(hydrated, gabor.flicker, 'false') }" :disabled="!flickerRowEnabled" @click="setGabor({ flicker: false }, 'flicker')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpFlicker" v-html="t('helpFlicker')"></span>
                        </div>
                    </SettingsAccordionSection>

                    <!-- Sub-section: Spatial Configuration -->
                    <SettingsAccordionSection :id="3" header-key="lblSettingGroup3" :open="openAccordion === 3" visible-in="gabor" @toggle="emit('toggle', 3)">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingPermanentCross">{{ t('lblSettingPermanentCross') }}</span>
                                <div id="select-permanent-cross" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.permanentCross, 'true'))" :class="{ active: pillActive(hydrated, gabor.permanentCross, 'true') }" @click="setGabor({ permanentCross: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.permanentCross, 'false'))" :class="{ active: pillActive(hydrated, gabor.permanentCross, 'false') }" @click="setGabor({ permanentCross: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpPermanentCross" v-html="t('helpPermanentCross')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingLowContrast">{{ t('lblSettingLowContrast') }}</span>
                                <div id="select-low-contrast" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.lowContrast, 'true'))" :class="{ active: pillActive(hydrated, gabor.lowContrast, 'true') }" @click="setGabor({ lowContrast: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.lowContrast, 'false'))" :class="{ active: pillActive(hydrated, gabor.lowContrast, 'false') }" @click="setGabor({ lowContrast: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpLowContrast" v-html="t('helpLowContrast')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingDynamicLevelDrift">{{ t('lblSettingDynamicLevelDrift') }}</span>
                                <div id="select-dynamic-level-drift" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.dynamicLevelDrift, 'true'))" :class="{ active: pillActive(hydrated, gabor.dynamicLevelDrift, 'true') }" @click="setGabor({ dynamicLevelDrift: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.dynamicLevelDrift, 'false'))" :class="{ active: pillActive(hydrated, gabor.dynamicLevelDrift, 'false') }" @click="setGabor({ dynamicLevelDrift: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpDynamicLevelDrift" v-html="t('helpDynamicLevelDrift')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingDensityVariance">{{ t('lblSettingDensityVariance') }}</span>
                                <div id="select-density-variance" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.densityVariance, 'true'))" :class="{ active: pillActive(hydrated, gabor.densityVariance, 'true') }" @click="setGabor({ densityVariance: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.densityVariance, 'false'))" :class="{ active: pillActive(hydrated, gabor.densityVariance, 'false') }" @click="setGabor({ densityVariance: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpDensityVariance" v-html="t('helpDensityVariance')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingShapeVariance">{{ t('lblSettingShapeVariance') }}</span>
                                <div id="select-shape-variance" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.shapeVariance, 'true'))" :class="{ active: pillActive(hydrated, gabor.shapeVariance, 'true') }" @click="setGabor({ shapeVariance: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.shapeVariance, 'false'))" :class="{ active: pillActive(hydrated, gabor.shapeVariance, 'false') }" @click="setGabor({ shapeVariance: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpShapeVariance" v-html="t('helpShapeVariance')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingPeripheral">{{ t('lblSettingPeripheral') }}</span>
                                <div id="select-peripheral" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.peripheral, 'true'))" :class="{ active: pillActive(hydrated, gabor.peripheral, 'true') }" @click="setGabor({ peripheral: true }, 'peripheral')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.peripheral, 'false'))" :class="{ active: pillActive(hydrated, gabor.peripheral, 'false') }" @click="setGabor({ peripheral: false }, 'peripheral')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpPeripheral" v-html="t('helpPeripheral')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingCrowding">{{ t('lblSettingCrowding') }}</span>
                                <div id="select-crowding" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.crowding.enabled, 'true'))" :class="{ active: pillActive(hydrated, gabor.crowding.enabled, 'true') }" @click="setCrowding({ enabled: true }, 'crowding')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.crowding.enabled, 'false'))" :class="{ active: pillActive(hydrated, gabor.crowding.enabled, 'false') }" @click="setCrowding({ enabled: false }, 'crowding')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpCrowding" v-html="t('helpCrowding')"></span>
                        </div>
                        <div class="settings-row" id="row-crowding-mode" style="flex-direction: column; align-items: flex-start; gap: 4px;" :style="{ opacity: gabor.crowding.enabled ? '1' : '0.5' }">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingCrowdingMode">{{ t('lblSettingCrowdingMode') }}</span>
                                <div id="select-crowding-mode" class="pill-group" style="--pill-group-max: 65%;" :style="{ pointerEvents: gabor.crowding.enabled ? 'auto' : 'none' }">
                                    <button type="button" class="pill-btn" data-value="vertical" :aria-pressed="String(pillActive(hydrated, gabor.crowding.mode, 'vertical'))" :class="{ active: pillActive(hydrated, gabor.crowding.mode, 'vertical') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ mode: 'vertical' })" data-i18n="optCrowdingVertical">{{ t('optCrowdingVertical') }}</button>
                                    <button type="button" class="pill-btn" data-value="horizontal" :aria-pressed="String(pillActive(hydrated, gabor.crowding.mode, 'horizontal'))" :class="{ active: pillActive(hydrated, gabor.crowding.mode, 'horizontal') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ mode: 'horizontal' })" data-i18n="optCrowdingHorizontal">{{ t('optCrowdingHorizontal') }}</button>
                                    <button type="button" class="pill-btn" data-value="all" :aria-pressed="String(pillActive(hydrated, gabor.crowding.mode, 'all'))" :class="{ active: pillActive(hydrated, gabor.crowding.mode, 'all') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ mode: 'all' })" data-i18n="optCrowdingAll">{{ t('optCrowdingAll') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpCrowdingMode" v-html="t('helpCrowdingMode')"></span>
                        </div>
                        <div class="settings-row" id="row-flanker-distance" style="flex-direction: column; align-items: flex-start; gap: 4px;" :style="{ opacity: gabor.crowding.enabled ? '1' : '0.5' }">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingFlankerDistance">{{ t('lblSettingFlankerDistance') }}</span>
                                <div id="select-flanker-distance" class="pill-group" style="--pill-group-max: 55%;" :style="{ pointerEvents: gabor.crowding.enabled ? 'auto' : 'none' }">
                                    <button type="button" class="pill-btn" data-value="2" :aria-pressed="String(pillActive(hydrated, gabor.crowding.flankerDistance, '2'))" :class="{ active: pillActive(hydrated, gabor.crowding.flankerDistance, '2') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ flankerDistance: 2 })" data-i18n="optFlankerDistanceClose">{{ t('optFlankerDistanceClose') }}</button>
                                    <button type="button" class="pill-btn" data-value="4" :aria-pressed="String(pillActive(hydrated, gabor.crowding.flankerDistance, '4'))" :class="{ active: pillActive(hydrated, gabor.crowding.flankerDistance, '4') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ flankerDistance: 4 })" data-i18n="optFlankerDistanceFar">{{ t('optFlankerDistanceFar') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpFlankerDistance" v-html="t('helpFlankerDistance')"></span>
                        </div>
                        <div class="settings-row" id="row-orthogonal" style="flex-direction: column; align-items: flex-start; gap: 4px;" :style="{ opacity: gabor.crowding.enabled ? '1' : '0.5' }">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingOrthogonal">{{ t('lblSettingOrthogonal') }}</span>
                                <div id="select-orthogonal-flankers" class="pill-group" style="--pill-group-max: 45%;" :style="{ pointerEvents: gabor.crowding.enabled ? 'auto' : 'none' }">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.crowding.orthogonal, 'true'))" :class="{ active: pillActive(hydrated, gabor.crowding.orthogonal, 'true') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ orthogonal: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.crowding.orthogonal, 'false'))" :class="{ active: pillActive(hydrated, gabor.crowding.orthogonal, 'false') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ orthogonal: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpOrthogonal" v-html="t('helpOrthogonal')"></span>
                        </div>
                        <div class="settings-row" id="row-dynamic" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;" :style="{ opacity: gabor.crowding.enabled ? '1' : '0.5' }">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingDynamic">{{ t('lblSettingDynamic') }}</span>
                                <div id="select-dynamic-flankers" class="pill-group" style="--pill-group-max: 45%;" :style="{ pointerEvents: gabor.crowding.enabled ? 'auto' : 'none' }">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, gabor.crowding.dynamic, 'true'))" :class="{ active: pillActive(hydrated, gabor.crowding.dynamic, 'true') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ dynamic: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, gabor.crowding.dynamic, 'false'))" :class="{ active: pillActive(hydrated, gabor.crowding.dynamic, 'false') }" :disabled="!gabor.crowding.enabled" @click="setCrowding({ dynamic: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpDynamic" v-html="t('helpDynamic')"></span>
                        </div>
                    </SettingsAccordionSection>
</template>
