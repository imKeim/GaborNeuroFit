<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { pillActive, visibleInMode } from '../../settings/pills'
import { useSettingsEditor } from '../../settings/useSettingsEditor'
import SettingsAccordionSection from './SettingsAccordionSection.vue'

defineProps<{ hydrated: boolean; openAccordion: number | null }>()

const emit = defineEmits<{ (e: 'toggle', id: 6): void }>()

const { settings, mode } = useSession()
const { t } = useI18n()
const { setRds } = useSettingsEditor()
</script>

<template>
                    <!-- Sub-section: Depth Parameters -->
                    <div class="settings-group settings-group--dashed" data-visible-in="rds" v-show="visibleInMode(mode, 'rds')">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsStartDisparity" style="color: #cbd5e1;">{{ t('lblSettingRdsStartDisparity') }}</span>
                                <div id="select-rds-start-disparity" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="8" :aria-pressed="String(pillActive(hydrated, settings.rds.startDisparity, '8'))" :class="{ active: pillActive(hydrated, settings.rds.startDisparity, '8') }" @click="setRds({ startDisparity: 8 })">8px</button>
                                    <button type="button" class="pill-btn" data-value="6" :aria-pressed="String(pillActive(hydrated, settings.rds.startDisparity, '6'))" :class="{ active: pillActive(hydrated, settings.rds.startDisparity, '6') }" @click="setRds({ startDisparity: 6 })">6px</button>
                                    <button type="button" class="pill-btn" data-value="4" :aria-pressed="String(pillActive(hydrated, settings.rds.startDisparity, '4'))" :class="{ active: pillActive(hydrated, settings.rds.startDisparity, '4') }" @click="setRds({ startDisparity: 4 })">4px</button>
                                    <button type="button" class="pill-btn" data-value="2" :aria-pressed="String(pillActive(hydrated, settings.rds.startDisparity, '2'))" :class="{ active: pillActive(hydrated, settings.rds.startDisparity, '2') }" @click="setRds({ startDisparity: 2 })">2px</button>
                                    <button type="button" class="pill-btn" data-value="1" :aria-pressed="String(pillActive(hydrated, settings.rds.startDisparity, '1'))" :class="{ active: pillActive(hydrated, settings.rds.startDisparity, '1') }" @click="setRds({ startDisparity: 1 })">1px</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsStartDisparity" v-html="t('helpRdsStartDisparity')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsDotSize" style="color: #cbd5e1;">{{ t('lblSettingRdsDotSize') }}</span>
                                <div id="select-rds-dot-size" class="pill-group" style="--pill-group-max: 35%;">
                                    <button type="button" class="pill-btn" data-value="2" :aria-pressed="String(pillActive(hydrated, settings.rds.dotSize, '2'))" :class="{ active: pillActive(hydrated, settings.rds.dotSize, '2') }" @click="setRds({ dotSize: 2 })" data-i18n="optRdsSizeSmall">{{ t('optRdsSizeSmall') }}</button>
                                    <button type="button" class="pill-btn" data-value="4" :aria-pressed="String(pillActive(hydrated, settings.rds.dotSize, '4'))" :class="{ active: pillActive(hydrated, settings.rds.dotSize, '4') }" @click="setRds({ dotSize: 4 })" data-i18n="optRdsSizeMedium">{{ t('optRdsSizeMedium') }}</button>
                                    <button type="button" class="pill-btn" data-value="6" :aria-pressed="String(pillActive(hydrated, settings.rds.dotSize, '6'))" :class="{ active: pillActive(hydrated, settings.rds.dotSize, '6') }" @click="setRds({ dotSize: 6 })" data-i18n="optRdsSizeLarge">{{ t('optRdsSizeLarge') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsDotSize" v-html="t('helpRdsDotSize')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsDensity" style="color: #cbd5e1;">{{ t('lblSettingRdsDensity') }}</span>
                                <div id="select-rds-density" class="pill-group" style="--pill-group-max: 40%;">
                                    <button type="button" class="pill-btn" data-value="0.35" :aria-pressed="String(pillActive(hydrated, settings.rds.density, '0.35'))" :class="{ active: pillActive(hydrated, settings.rds.density, '0.35') }" @click="setRds({ density: 0.35 })" data-i18n="optRdsDensityLow">{{ t('optRdsDensityLow') }}</button>
                                    <button type="button" class="pill-btn" data-value="0.5" :aria-pressed="String(pillActive(hydrated, settings.rds.density, '0.5'))" :class="{ active: pillActive(hydrated, settings.rds.density, '0.5') }" @click="setRds({ density: 0.5 })" data-i18n="optRdsDensityStandard">{{ t('optRdsDensityStandard') }}</button>
                                    <button type="button" class="pill-btn" data-value="0.65" :aria-pressed="String(pillActive(hydrated, settings.rds.density, '0.65'))" :class="{ active: pillActive(hydrated, settings.rds.density, '0.65') }" @click="setRds({ density: 0.65 })" data-i18n="optRdsDensityHigh">{{ t('optRdsDensityHigh') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsDensity" v-html="t('helpRdsDensity')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsAutonext" style="color: #cbd5e1;">{{ t('lblSettingRdsAutonext') }}</span>
                                <div id="select-rds-autonext" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, settings.rds.autoAdvance, 'true'))" :class="{ active: pillActive(hydrated, settings.rds.autoAdvance, 'true') }" @click="setRds({ autoAdvance: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, settings.rds.autoAdvance, 'false'))" :class="{ active: pillActive(hydrated, settings.rds.autoAdvance, 'false') }" @click="setRds({ autoAdvance: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsAutonext" v-html="t('helpRdsAutonext')"></span>
                        </div>
                    </div>

                    <!-- Sub-section: Dynamics & Pursuit -->
                    <SettingsAccordionSection :id="6" header-key="lblSettingGroup6" :open="openAccordion === 6" visible-in="rds" @toggle="emit('toggle', 6)">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsPermanentCross">{{ t('lblSettingRdsPermanentCross') }}</span>
                                <div id="select-rds-permanent-cross" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, settings.rds.permanentCross, 'true'))" :class="{ active: pillActive(hydrated, settings.rds.permanentCross, 'true') }" @click="setRds({ permanentCross: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, settings.rds.permanentCross, 'false'))" :class="{ active: pillActive(hydrated, settings.rds.permanentCross, 'false') }" @click="setRds({ permanentCross: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsPermanentCross" v-html="t('helpRdsPermanentCross')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsDynamic">{{ t('lblSettingRdsDynamic') }}</span>
                                <div id="select-rds-dynamic" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, settings.rds.dynamic, 'true'))" :class="{ active: pillActive(hydrated, settings.rds.dynamic, 'true') }" @click="setRds({ dynamic: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, settings.rds.dynamic, 'false'))" :class="{ active: pillActive(hydrated, settings.rds.dynamic, 'false') }" @click="setRds({ dynamic: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsDynamic" v-html="t('helpRdsDynamic')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsRandomizeVertical">{{ t('lblSettingRdsRandomizeVertical') }}</span>
                                <div id="select-rds-randomize-vertical" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, settings.rds.randomizeVertical, 'true'))" :class="{ active: pillActive(hydrated, settings.rds.randomizeVertical, 'true') }" @click="setRds({ randomizeVertical: true }, 'rdsRandomizeVertical')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, settings.rds.randomizeVertical, 'false'))" :class="{ active: pillActive(hydrated, settings.rds.randomizeVertical, 'false') }" @click="setRds({ randomizeVertical: false }, 'rdsRandomizeVertical')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsRandomizeVertical" v-html="t('helpRdsRandomizeVertical')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsFloating">{{ t('lblSettingRdsFloating') }}</span>
                                <div id="select-rds-floating" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, settings.rds.floating, 'true'))" :class="{ active: pillActive(hydrated, settings.rds.floating, 'true') }" @click="setRds({ floating: true }, 'rdsIsFloating')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, settings.rds.floating, 'false'))" :class="{ active: pillActive(hydrated, settings.rds.floating, 'false') }" @click="setRds({ floating: false }, 'rdsIsFloating')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsFloating" v-html="t('helpRdsFloating')"></span>
                        </div>
                        <div class="settings-row" id="row-rds-floating-speed" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;" :style="{ opacity: settings.rds.floating ? '1' : '0.5' }">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingRdsFloatSpeed">{{ t('lblSettingRdsFloatSpeed') }}</span>
                                <div id="select-rds-float-speed" class="pill-group" style="--pill-group-max: 45%;" :style="{ pointerEvents: settings.rds.floating ? 'auto' : 'none' }">
                                    <button type="button" class="pill-btn" data-value="slow" :aria-pressed="String(pillActive(hydrated, settings.rds.floatSpeed, 'slow'))" :class="{ active: pillActive(hydrated, settings.rds.floatSpeed, 'slow') }" :disabled="!settings.rds.floating" @click="setRds({ floatSpeed: 'slow' })" data-i18n="optRdsSpeedSlow">{{ t('optRdsSpeedSlow') }}</button>
                                    <button type="button" class="pill-btn" data-value="medium" :aria-pressed="String(pillActive(hydrated, settings.rds.floatSpeed, 'medium'))" :class="{ active: pillActive(hydrated, settings.rds.floatSpeed, 'medium') }" :disabled="!settings.rds.floating" @click="setRds({ floatSpeed: 'medium' })" data-i18n="optRdsSpeedMedium">{{ t('optRdsSpeedMedium') }}</button>
                                    <button type="button" class="pill-btn" data-value="fast" :aria-pressed="String(pillActive(hydrated, settings.rds.floatSpeed, 'fast'))" :class="{ active: pillActive(hydrated, settings.rds.floatSpeed, 'fast') }" :disabled="!settings.rds.floating" @click="setRds({ floatSpeed: 'fast' })" data-i18n="optRdsSpeedFast">{{ t('optRdsSpeedFast') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpRdsFloatSpeed" v-html="t('helpRdsFloatSpeed')"></span>
                        </div>
                    </SettingsAccordionSection>
</template>
