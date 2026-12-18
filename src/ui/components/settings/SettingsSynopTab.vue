<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { pillActive, visibleInMode } from '../../settings/pills'
import { useSettingsEditor } from '../../settings/useSettingsEditor'
import SettingsAccordionSection from './SettingsAccordionSection.vue'

defineProps<{ hydrated: boolean; openAccordion: number | null }>()

const emit = defineEmits<{ (e: 'toggle', id: 5): void }>()

const { settings, mode } = useSession()
const { t } = useI18n()
const { setSynop } = useSettingsEditor()
</script>

<template>
                    <!-- Sub-section: Oculomotor Physics -->
                    <div class="settings-group settings-group--dashed" data-visible-in="synoptophore" v-show="visibleInMode(mode, 'synoptophore')">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingPullSpeed" style="color: #cbd5e1;">{{ t('lblSettingPullSpeed') }}</span>
                                <div id="select-pull-speed" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="1500" :aria-pressed="String(pillActive(hydrated, settings.synop.pullSpeed, '1500'))" :class="{ active: pillActive(hydrated, settings.synop.pullSpeed, '1500') }" @click="setSynop({ pullSpeed: 1500 })" data-i18n="optPullSpeed15">{{ t('optPullSpeed15') }}</button>
                                    <button type="button" class="pill-btn" data-value="2500" :aria-pressed="String(pillActive(hydrated, settings.synop.pullSpeed, '2500'))" :class="{ active: pillActive(hydrated, settings.synop.pullSpeed, '2500') }" @click="setSynop({ pullSpeed: 2500 })" data-i18n="optPullSpeed25">{{ t('optPullSpeed25') }}</button>
                                    <button type="button" class="pill-btn" data-value="4000" :aria-pressed="String(pillActive(hydrated, settings.synop.pullSpeed, '4000'))" :class="{ active: pillActive(hydrated, settings.synop.pullSpeed, '4000') }" @click="setSynop({ pullSpeed: 4000 })" data-i18n="optPullSpeed40">{{ t('optPullSpeed40') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSynopPullSpeed" v-html="t('helpSynopPullSpeed')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingTargetType" style="color: #cbd5e1;">{{ t('lblSettingTargetType') }}</span>
                                <div id="select-target-type" class="pill-group" style="--pill-group-max: 50%;">
                                    <button type="button" class="pill-btn" data-value="ring-dot" :aria-pressed="String(pillActive(hydrated, settings.synop.targetType, 'ring-dot'))" :class="{ active: pillActive(hydrated, settings.synop.targetType, 'ring-dot') }" @click="setSynop({ targetType: 'ring-dot' })" data-i18n="optTargetRing">{{ t('optTargetRing') }}</button>
                                    <button type="button" class="pill-btn" data-value="cross-square" :aria-pressed="String(pillActive(hydrated, settings.synop.targetType, 'cross-square'))" :class="{ active: pillActive(hydrated, settings.synop.targetType, 'cross-square') }" @click="setSynop({ targetType: 'cross-square' })" data-i18n="optTargetSquare">{{ t('optTargetSquare') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpTargetType" v-html="t('helpTargetType')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingTargetSize" style="color: #cbd5e1;">{{ t('lblSettingTargetSize') }}</span>
                                <div id="select-target-size" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="65" :aria-pressed="String(pillActive(hydrated, settings.synop.targetSize, '65'))" :class="{ active: pillActive(hydrated, settings.synop.targetSize, '65') }" @click="setSynop({ targetSize: 65 })" data-i18n="optSizeMacular">{{ t('optSizeMacular') }}</button>
                                    <button type="button" class="pill-btn" data-value="45" :aria-pressed="String(pillActive(hydrated, settings.synop.targetSize, '45'))" :class="{ active: pillActive(hydrated, settings.synop.targetSize, '45') }" @click="setSynop({ targetSize: 45 })" data-i18n="optSizeParamacular">{{ t('optSizeParamacular') }}</button>
                                    <button type="button" class="pill-btn" data-value="30" :aria-pressed="String(pillActive(hydrated, settings.synop.targetSize, '30'))" :class="{ active: pillActive(hydrated, settings.synop.targetSize, '30') }" @click="setSynop({ targetSize: 30 })" data-i18n="optSizeFoveal">{{ t('optSizeFoveal') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpTargetSize" v-html="t('helpTargetSize')"></span>
                        </div>
                    </div>

                    <!-- Sub-section: Sensory Support -->
                    <SettingsAccordionSection :id="5" header-key="lblSettingGroup5" :open="openAccordion === 5" visible-in="synoptophore" @toggle="emit('toggle', 5)">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingSynopLazyGrid">{{ t('lblSettingSynopLazyGrid') }}</span>
                                <div id="select-synop-lazy-grid" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, settings.synop.lazyGrid, 'true'))" :class="{ active: pillActive(hydrated, settings.synop.lazyGrid, 'true') }" @click="setSynop({ lazyGrid: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, settings.synop.lazyGrid, 'false'))" :class="{ active: pillActive(hydrated, settings.synop.lazyGrid, 'false') }" @click="setSynop({ lazyGrid: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSynopLazyGrid" v-html="t('helpSynopLazyGrid')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingSynopStrongGrid">{{ t('lblSettingSynopStrongGrid') }}</span>
                                <div id="select-synop-strong-grid" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, settings.synop.strongGrid, 'true'))" :class="{ active: pillActive(hydrated, settings.synop.strongGrid, 'true') }" @click="setSynop({ strongGrid: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, settings.synop.strongGrid, 'false'))" :class="{ active: pillActive(hydrated, settings.synop.strongGrid, 'false') }" @click="setSynop({ strongGrid: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSynopStrongGrid" v-html="t('helpSynopStrongGrid')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingSynopFlicker">{{ t('lblSettingSynopFlicker') }}</span>
                                <div id="select-synop-flicker" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, settings.synop.flicker, 'true'))" :class="{ active: pillActive(hydrated, settings.synop.flicker, 'true') }" @click="setSynop({ flicker: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, settings.synop.flicker, 'false'))" :class="{ active: pillActive(hydrated, settings.synop.flicker, 'false') }" @click="setSynop({ flicker: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSynopFlicker" v-html="t('helpSynopFlicker')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingSynopLockY">{{ t('lblSettingSynopLockY') }}</span>
                                <div id="select-synop-lock-y" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, settings.synop.lockVertical, 'true'))" :class="{ active: pillActive(hydrated, settings.synop.lockVertical, 'true') }" @click="setSynop({ lockVertical: true }, 'synopLockY')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, settings.synop.lockVertical, 'false'))" :class="{ active: pillActive(hydrated, settings.synop.lockVertical, 'false') }" @click="setSynop({ lockVertical: false }, 'synopLockY')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSynopLockY" v-html="t('helpSynopLockY')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingSynopLockX">{{ t('lblSettingSynopLockX') }}</span>
                                <div id="select-synop-lock-x" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, settings.synop.lockHorizontal, 'true'))" :class="{ active: pillActive(hydrated, settings.synop.lockHorizontal, 'true') }" @click="setSynop({ lockHorizontal: true }, 'synopLockX')" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, settings.synop.lockHorizontal, 'false'))" :class="{ active: pillActive(hydrated, settings.synop.lockHorizontal, 'false') }" @click="setSynop({ lockHorizontal: false }, 'synopLockX')" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSynopLockX" v-html="t('helpSynopLockX')"></span>
                        </div>
                    </SettingsAccordionSection>
</template>
