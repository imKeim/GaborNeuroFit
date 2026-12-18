<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { pillActive, visibleInMode } from '../../settings/pills'
import { useSettingsEditor } from '../../settings/useSettingsEditor'

defineProps<{ hydrated: boolean }>()

const { settings, mode } = useSession()
const { t } = useI18n()
const { setSystem, setGabor, setRds } = useSettingsEditor()

const gabor = computed(() => settings.value.gabor)
const rds = computed(() => settings.value.rds)
</script>

<template>
                    <div class="settings-group">
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingLang" style="color: #cbd5e1;">{{ t('lblSettingLang') }}</span>
                                <div id="select-lang" class="pill-group">
                                    <button type="button" class="pill-btn" data-value="en" :aria-pressed="String(pillActive(hydrated, settings.system.lang, 'en'))" :class="{ active: pillActive(hydrated, settings.system.lang, 'en') }" @click="setSystem({ lang: 'en' })">🇬🇧 EN</button>
                                    <button type="button" class="pill-btn" data-value="ru" :aria-pressed="String(pillActive(hydrated, settings.system.lang, 'ru'))" :class="{ active: pillActive(hydrated, settings.system.lang, 'ru') }" @click="setSystem({ lang: 'ru' })">🇷🇺 RU</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpLang" v-html="t('helpLang')"></span>
                        </div>
                        <div class="settings-row" data-visible-in="gabor" v-show="visibleInMode(mode, 'gabor')" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingLimit" style="color: #cbd5e1;">{{ t('lblSettingLimit') }}</span>
                                <div id="select-session-limit" class="pill-group">
                                    <button type="button" class="pill-btn" data-value="0" :aria-pressed="String(pillActive(hydrated, gabor.sessionLimit, '0'))" :class="{ active: pillActive(hydrated, gabor.sessionLimit, '0') }" @click="setGabor({ sessionLimit: 0 })" data-i18n="optLimitOff">{{ t('optLimitOff') }}</button>
                                    <button type="button" class="pill-btn" data-value="40" :aria-pressed="String(pillActive(hydrated, gabor.sessionLimit, '40'))" :class="{ active: pillActive(hydrated, gabor.sessionLimit, '40') }" @click="setGabor({ sessionLimit: 40 })">40</button>
                                    <button type="button" class="pill-btn" data-value="80" :aria-pressed="String(pillActive(hydrated, gabor.sessionLimit, '80'))" :class="{ active: pillActive(hydrated, gabor.sessionLimit, '80') }" @click="setGabor({ sessionLimit: 80 })">80</button>
                                    <button type="button" class="pill-btn" data-value="120" :aria-pressed="String(pillActive(hydrated, gabor.sessionLimit, '120'))" :class="{ active: pillActive(hydrated, gabor.sessionLimit, '120') }" @click="setGabor({ sessionLimit: 120 })">120</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSessionLimit" v-html="t('helpSessionLimit')"></span>
                        </div>
                        <div class="settings-row" data-visible-in="rds" v-show="visibleInMode(mode, 'rds')" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.03); padding-bottom: 8px; margin-bottom: 8px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingLimit" style="color: #cbd5e1;">{{ t('lblSettingLimit') }}</span>
                                <div id="select-rds-session-limit" class="pill-group">
                                    <button type="button" class="pill-btn" data-value="0" :aria-pressed="String(pillActive(hydrated, rds.sessionLimit, '0'))" :class="{ active: pillActive(hydrated, rds.sessionLimit, '0') }" @click="setRds({ sessionLimit: 0 })" data-i18n="optLimitOff">{{ t('optLimitOff') }}</button>
                                    <button type="button" class="pill-btn" data-value="15" :aria-pressed="String(pillActive(hydrated, rds.sessionLimit, '15'))" :class="{ active: pillActive(hydrated, rds.sessionLimit, '15') }" @click="setRds({ sessionLimit: 15 })">15</button>
                                    <button type="button" class="pill-btn" data-value="30" :aria-pressed="String(pillActive(hydrated, rds.sessionLimit, '30'))" :class="{ active: pillActive(hydrated, rds.sessionLimit, '30') }" @click="setRds({ sessionLimit: 30 })">30</button>
                                    <button type="button" class="pill-btn" data-value="45" :aria-pressed="String(pillActive(hydrated, rds.sessionLimit, '45'))" :class="{ active: pillActive(hydrated, rds.sessionLimit, '45') }" @click="setRds({ sessionLimit: 45 })">45</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSessionLimit" v-html="t('helpSessionLimit')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.05); padding-bottom: 10px; margin-bottom: 14px;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingTimerLimit" style="color: #cbd5e1;">{{ t('lblSettingTimerLimit') }}</span>
                                <div id="select-timer-limit" class="pill-group">
                                    <button type="button" class="pill-btn" data-value="0" :aria-pressed="String(pillActive(hydrated, gabor.timerLimitMinutes, '0'))" :class="{ active: pillActive(hydrated, gabor.timerLimitMinutes, '0') }" @click="setGabor({ timerLimitMinutes: 0 })" data-i18n="optTimerOff">{{ t('optTimerOff') }}</button>
                                    <button type="button" class="pill-btn" data-value="5" :aria-pressed="String(pillActive(hydrated, gabor.timerLimitMinutes, '5'))" :class="{ active: pillActive(hydrated, gabor.timerLimitMinutes, '5') }" @click="setGabor({ timerLimitMinutes: 5 })" data-i18n="optTimer5">{{ t('optTimer5') }}</button>
                                    <button type="button" class="pill-btn" data-value="10" :aria-pressed="String(pillActive(hydrated, gabor.timerLimitMinutes, '10'))" :class="{ active: pillActive(hydrated, gabor.timerLimitMinutes, '10') }" @click="setGabor({ timerLimitMinutes: 10 })" data-i18n="optTimer10">{{ t('optTimer10') }}</button>
                                    <button type="button" class="pill-btn" data-value="15" :aria-pressed="String(pillActive(hydrated, gabor.timerLimitMinutes, '15'))" :class="{ active: pillActive(hydrated, gabor.timerLimitMinutes, '15') }" @click="setGabor({ timerLimitMinutes: 15 })" data-i18n="optTimer15">{{ t('optTimer15') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpTimerLimit" v-html="t('helpTimerLimit')"></span>
                        </div>
                        <div class="settings-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                            <div class="pill-row" style="width: 100%; border-bottom: none; padding-bottom: 0; margin-bottom: 0;">
                                <span class="settings-label" data-i18n="lblSettingMonoAudio" style="color: #cbd5e1;">{{ t('lblSettingMonoAudio') }}</span>
                                <div id="select-mono-audio" class="pill-group" style="--pill-group-max: 45%;">
                                    <button type="button" class="pill-btn" data-value="true" :aria-pressed="String(pillActive(hydrated, settings.system.monoAudio, 'true'))" :class="{ active: pillActive(hydrated, settings.system.monoAudio, 'true') }" @click="setSystem({ monoAudio: true })" data-i18n="optAutonextOn">{{ t('optAutonextOn') }}</button>
                                    <button type="button" class="pill-btn" data-value="false" :aria-pressed="String(pillActive(hydrated, settings.system.monoAudio, 'false'))" :class="{ active: pillActive(hydrated, settings.system.monoAudio, 'false') }" @click="setSystem({ monoAudio: false })" data-i18n="optAutonextOff">{{ t('optAutonextOff') }}</button>
                                </div>
                            </div>
                            <span class="settings-help" data-i18n-html="helpSettingMonoAudio" v-html="t('helpSettingMonoAudio')"></span>
                        </div>
                    </div>
</template>
