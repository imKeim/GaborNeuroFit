<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { applyPreset } from '../../../core/settings/presets'
import type { SettingsV2 } from '../../../core/settings/schema'
import type { AppMode, GaborPreset } from '../../../core/types/clinical'
import SettingsRow from './SettingsRow.vue'

const session = useSession()
const { settings, mode, fusionTestActive } = session
const { t, locale } = useI18n()

watch(
  () => settings.value.system.lang,
  (lang) => {
    locale.value = lang
    document.documentElement.lang = lang
  },
  { immediate: true }
)

const tabs: { id: AppMode; label: string }[] = [
  { id: 'gabor', label: 'tabGabor' },
  { id: 'rds', label: 'tabRDS' },
  { id: 'synoptophore', label: 'tabSynop' },
].map((tab) => ({ id: tab.id as AppMode, label: tab.label }))

const presets: { mode: GaborPreset; titleKey: string; descKey: string }[] = [
  { mode: 'occlusion', titleKey: 'lblCompactPresetOcclusion', descKey: 'optPresetOcclusion' },
  { mode: 'binocular', titleKey: 'lblCompactPresetBinocular', descKey: 'optPresetBinocular' },
  { mode: 'flicker', titleKey: 'lblCompactPresetFlicker', descKey: 'optPresetFlicker' },
  { mode: 'peripheral', titleKey: 'lblCompactPresetPeripheral', descKey: 'optPresetPeripheral' },
  { mode: 'blitz', titleKey: 'lblCompactPresetBlitz', descKey: 'optPresetBlitz' },
  { mode: 'custom', titleKey: 'lblCompactPresetCustom', descKey: 'optPresetCustom' },
]

const onOff = computed(() => [
  { value: true, label: t('optAutonextOn') },
  { value: false, label: t('optAutonextOff') },
])

const levelOptions = [1, 2, 3, 4, 5].map((value) => ({ value, label: String(value) }))
const sessionLimits = [0, 40, 80, 120].map((value) => ({ value, label: value === 0 ? t('optLimitOff') : String(value) }))
const flashOptions = computed(() => [
  { value: 'adaptive', label: t('optFlashAdaptive') },
  { value: '100', label: t('optFlash100') },
  { value: '200', label: t('optFlash200') },
  { value: '350', label: t('optFlash350') },
])
const timerOptions = computed(() => [
  { value: 0, label: t('optTimerOff') },
  { value: 5, label: t('optTimer5') },
  { value: 10, label: t('optTimer10') },
  { value: 15, label: t('optTimer15') },
])
const crowdingModes = computed(() => [
  { value: 'vertical', label: t('optCrowdingVertical') },
  { value: 'horizontal', label: t('optCrowdingHorizontal') },
  { value: 'all', label: t('optCrowdingAll') },
])
const flankerOptions = computed(() => [
  { value: 2, label: t('optFlankerDistanceClose') },
  { value: 4, label: t('optFlankerDistanceFar') },
])
const pullSpeeds = computed(() => [
  { value: 1500, label: t('optPullSpeed15') },
  { value: 2500, label: t('optPullSpeed25') },
  { value: 4000, label: t('optPullSpeed40') },
])
const targetTypes = computed(() => [
  { value: 'ring-dot', label: t('optTargetRing') },
  { value: 'cross-square', label: t('optTargetSquare') },
])
const targetSizes = computed(() => [
  { value: 65, label: t('optSizeMacular') },
  { value: 45, label: t('optSizeParamacular') },
  { value: 30, label: t('optSizeFoveal') },
])
const disparities = [8, 6, 4, 2, 1].map((value) => ({ value, label: `${value}px` }))
const dotSizes = computed(() => [
  { value: 2, label: t('optRdsSizeSmall') },
  { value: 4, label: t('optRdsSizeMedium') },
  { value: 6, label: t('optRdsSizeLarge') },
])
const densities = computed(() => [
  { value: 0.35, label: t('optRdsDensityLow') },
  { value: 0.5, label: t('optRdsDensityStandard') },
  { value: 0.65, label: t('optRdsDensityHigh') },
])
const floatSpeeds = computed(() => [
  { value: 'slow', label: t('optRdsSpeedSlow') },
  { value: 'medium', label: t('optRdsSpeedMedium') },
  { value: 'fast', label: t('optRdsSpeedFast') },
])
const rdsLimits = [0, 15, 30, 45].map((value) => ({ value, label: value === 0 ? t('optLimitOff') : String(value) }))
const languages = computed(() => [
  { value: 'en', label: t('langEnglish') },
  { value: 'ru', label: t('langRussian') },
])
const sides = computed(() => [
  { value: 'left', label: t('optSideLeft') },
  { value: 'right', label: t('optSideRight') },
])

const gabor = computed(() => settings.value.gabor)
const synop = computed(() => settings.value.synop)
const rds = computed(() => settings.value.rds)
const hardware = computed(() => settings.value.hardware)

function update(next: SettingsV2): void {
  session.updateSettings(next)
}

function setGabor(patch: Partial<SettingsV2['gabor']>): void {
  update({ ...settings.value, gabor: { ...settings.value.gabor, ...patch } })
}

function setSynop(patch: Partial<SettingsV2['synop']>): void {
  update({ ...settings.value, synop: { ...settings.value.synop, ...patch } })
}

function setRds(patch: Partial<SettingsV2['rds']>): void {
  update({ ...settings.value, rds: { ...settings.value.rds, ...patch } })
}

function setHardware(patch: Partial<SettingsV2['hardware']>): void {
  update({ ...settings.value, hardware: { ...settings.value.hardware, ...patch } })
}

function setLanguage(lang: 'en' | 'ru'): void {
  update({ ...settings.value, system: { ...settings.value.system, lang } })
}

function choosePreset(preset: GaborPreset): void {
  update(applyPreset(settings.value, preset))
}

function setCalibration(kind: 'hardware' | 'synop', channel: 'r' | 'g' | 'b', raw: string): void {
  const value = Number(raw)
  if (!Number.isFinite(value)) return

  if (kind === 'hardware') {
    setHardware({ calibrators: { ...settings.value.hardware.calibrators, [channel]: value } })
  } else {
    setHardware({ synopCalibrators: { ...settings.value.hardware.synopCalibrators, [channel]: value } })
  }
}

function setStrongBalance(kind: 'hardware' | 'synop', raw: string): void {
  const percent = Math.max(10, Math.min(100, Number(raw)))
  if (!Number.isFinite(percent)) return
  const factor = percent / 100
  if (kind === 'hardware') setHardware({ strongEyeContrastFactor: factor })
  else setSynop({ strongEyeContrastFactor: factor })
}
</script>

<template>
  <section
    id="settings-modal"
    class="panel"
    :class="{ 'panel--translucent': fusionTestActive }"
    role="dialog"
    aria-modal="true"
    :aria-label="t('ariaSettings')"
  >
    <header class="panel__header">
      <h2 class="panel__title">{{ t('ariaSettings') }}</h2>
      <button id="settings-close" type="button" class="panel__close" :aria-label="t('btnClose')" @click="session.closeOverlay()">✕</button>
    </header>

    <nav class="panel__tabs">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        class="panel__tab"
        :class="{ 'panel__tab--active': mode === tab.id }"
        :data-tab="tab.id"
        @click="session.setMode(tab.id)"
      >{{ t(tab.label) }}</button>
    </nav>

    <div class="panel__body">
      <!-- General / hardware -->
      <h3 class="panel__group">{{ t('lblSettingGroup4') }}</h3>

      <SettingsRow
        :label="t('lblSettingLang')"
        :options="languages"
        :model-value="settings.system.lang"
        setting="lang"
        @update:model-value="(value) => setLanguage(value as 'en' | 'ru')"
      />
      <SettingsRow
        :label="t('lblSettingAnaglyph')"
        :options="onOff"
        :model-value="hardware.anaglyph"
        setting="anaglyph"
        @update:model-value="(value) => setHardware({ anaglyph: value as boolean })"
      />
      <SettingsRow
        :label="t('lblSettingRedSide')"
        :options="sides"
        :model-value="hardware.redEyeSide"
        setting="red-side"
        @update:model-value="(value) => setHardware({ redEyeSide: value as 'left' | 'right' })"
      />
      <SettingsRow
        :label="t('lblSettingLazySide')"
        :options="sides"
        :model-value="hardware.lazyEyeSide"
        setting="lazy-side"
        @update:model-value="(value) => setHardware({ lazyEyeSide: value as 'left' | 'right' })"
      />

      <div class="slider">
        <div class="slider__head">
          <span>{{ t('lblSettingStrongAttenuation') }}</span>
          <strong>{{ Math.round(hardware.strongEyeContrastFactor * 100) }}%</strong>
        </div>
        <input
          type="range"
          min="10"
          max="100"
          step="5"
          data-setting="strong-balance"
          :value="Math.round(hardware.strongEyeContrastFactor * 100)"
          @input="setStrongBalance('hardware', ($event.target as HTMLInputElement).value)"
        >
      </div>

      <div class="slider">
        <div class="slider__head"><span>{{ t('lblSettingLeftColor') }}</span><strong>{{ hardware.calibrators.r }}</strong></div>
        <input type="range" min="0" max="255" data-setting="calib-r" :value="hardware.calibrators.r" @input="setCalibration('hardware', 'r', ($event.target as HTMLInputElement).value)">
      </div>
      <div class="slider">
        <div class="slider__head"><span>{{ t('lblSettingRightColor') }} G</span><strong>{{ hardware.calibrators.g }}</strong></div>
        <input type="range" min="0" max="255" data-setting="calib-g" :value="hardware.calibrators.g" @input="setCalibration('hardware', 'g', ($event.target as HTMLInputElement).value)">
      </div>
      <div class="slider">
        <div class="slider__head"><span>{{ t('lblSettingRightColor') }} B</span><strong>{{ hardware.calibrators.b }}</strong></div>
        <input type="range" min="0" max="255" data-setting="calib-b" :value="hardware.calibrators.b" @input="setCalibration('hardware', 'b', ($event.target as HTMLInputElement).value)">
      </div>

      <button
        id="btn-fusion-test"
        type="button"
        class="panel__fusion"
        :class="{ 'panel__fusion--active': fusionTestActive }"
        @click="session.toggleFusionTest()"
      >{{ fusionTestActive ? t('btnFusionTestExit') : t('btnFusionTestLabel') }}</button>

      <!-- Gabor -->
      <template v-if="mode === 'gabor'">
        <h3 class="panel__group">{{ t('lblSettingGroup1') }}</h3>
        <div class="presets">
          <button
            v-for="preset in presets"
            :key="preset.mode"
            type="button"
            class="preset"
            :class="{ 'preset--active': gabor.preset === preset.mode }"
            :data-preset="preset.mode"
            @click="choosePreset(preset.mode)"
          >
            <span class="preset__title">{{ t(preset.titleKey) }}</span>
            <span class="preset__desc">{{ t(preset.descKey) }}</span>
          </button>
        </div>

        <h3 class="panel__group">{{ t('lblSettingGroup2') }}</h3>
        <SettingsRow :label="t('lblSettingStartLevel')" :options="levelOptions" :model-value="gabor.startLevel" setting="start-level" @update:model-value="(v) => setGabor({ startLevel: Number(v) })" />
        <SettingsRow :label="t('lblSettingLimit')" :options="sessionLimits" :model-value="gabor.sessionLimit" setting="session-limit" @update:model-value="(v) => setGabor({ sessionLimit: Number(v) })" />
        <SettingsRow :label="t('lblSettingAutonext')" :options="onOff" :model-value="gabor.autoAdvance" setting="auto-next" @update:model-value="(v) => setGabor({ autoAdvance: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingStageAdvance')" :options="onOff" :model-value="gabor.stageAdvance" setting="stage-advance" @update:model-value="(v) => setGabor({ stageAdvance: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingFlash')" :options="flashOptions" :model-value="gabor.flashDuration" setting="flash" @update:model-value="(v) => setGabor({ flashDuration: v as SettingsV2['gabor']['flashDuration'] })" />
        <SettingsRow :label="t('lblSettingTimerLimit')" :options="timerOptions" :model-value="gabor.timerLimitMinutes" setting="timer" @update:model-value="(v) => setGabor({ timerLimitMinutes: Number(v) })" />

        <h3 class="panel__group">{{ t('lblSettingGroup3') }}</h3>
        <SettingsRow :label="t('lblSettingPermanentCross')" :options="onOff" :model-value="gabor.permanentCross" setting="permanent-cross" @update:model-value="(v) => setGabor({ permanentCross: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingLowContrast')" :options="onOff" :model-value="gabor.lowContrast" setting="low-contrast" @update:model-value="(v) => setGabor({ lowContrast: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingDynamicLevelDrift')" :options="onOff" :model-value="gabor.dynamicLevelDrift" setting="level-drift" @update:model-value="(v) => setGabor({ dynamicLevelDrift: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingDensityVariance')" :options="onOff" :model-value="gabor.densityVariance" setting="density-variance" @update:model-value="(v) => setGabor({ densityVariance: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingShapeVariance')" :options="onOff" :model-value="gabor.shapeVariance" setting="shape-variance" @update:model-value="(v) => setGabor({ shapeVariance: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingPeripheral')" :options="onOff" :model-value="gabor.peripheral" setting="peripheral" @update:model-value="(v) => setGabor({ peripheral: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingCrowding')" :options="onOff" :model-value="gabor.crowding.enabled" setting="crowding" @update:model-value="(v) => setGabor({ crowding: { ...gabor.crowding, enabled: Boolean(v) } })" />
        <template v-if="gabor.crowding.enabled">
          <SettingsRow :label="t('lblSettingCrowdingMode')" :options="crowdingModes" :model-value="gabor.crowding.mode" setting="crowding-mode" @update:model-value="(v) => setGabor({ crowding: { ...gabor.crowding, mode: v as SettingsV2['gabor']['crowding']['mode'] } })" />
          <SettingsRow :label="t('lblSettingFlankerDistance')" :options="flankerOptions" :model-value="gabor.crowding.flankerDistance" setting="flanker-distance" @update:model-value="(v) => setGabor({ crowding: { ...gabor.crowding, flankerDistance: Number(v) as 2 | 4 } })" />
          <SettingsRow :label="t('lblSettingOrthogonal')" :options="onOff" :model-value="gabor.crowding.orthogonal" setting="orthogonal" @update:model-value="(v) => setGabor({ crowding: { ...gabor.crowding, orthogonal: Boolean(v) } })" />
          <SettingsRow :label="t('lblSettingDynamic')" :options="onOff" :model-value="gabor.crowding.dynamic" setting="dynamic-flankers" @update:model-value="(v) => setGabor({ crowding: { ...gabor.crowding, dynamic: Boolean(v) } })" />
        </template>
        <SettingsRow :label="t('lblSettingStatic')" :options="onOff" :model-value="gabor.static" setting="static" @update:model-value="(v) => setGabor({ static: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingFlicker')" :options="onOff" :model-value="gabor.flicker" setting="flicker" @update:model-value="(v) => setGabor({ flicker: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingFusionLock')" :options="onOff" :model-value="gabor.fusionLock" setting="fusion-lock" @update:model-value="(v) => setGabor({ fusionLock: Boolean(v) })" />
      </template>

      <!-- Synoptophore -->
      <template v-else-if="mode === 'synoptophore'">
        <h3 class="panel__group">{{ t('lblSettingGroup5') }}</h3>
        <SettingsRow :label="t('lblSettingPullSpeed')" :options="pullSpeeds" :model-value="synop.pullSpeed" setting="pull-speed" @update:model-value="(v) => setSynop({ pullSpeed: Number(v) })" />
        <SettingsRow :label="t('lblSettingTargetType')" :options="targetTypes" :model-value="synop.targetType" setting="target-type" @update:model-value="(v) => setSynop({ targetType: v as SettingsV2['synop']['targetType'] })" />
        <SettingsRow :label="t('lblSettingTargetSize')" :options="targetSizes" :model-value="synop.targetSize" setting="target-size" @update:model-value="(v) => setSynop({ targetSize: Number(v) })" />
        <SettingsRow :label="t('lblSettingSynopLazyGrid')" :options="onOff" :model-value="synop.lazyGrid" setting="lazy-grid" @update:model-value="(v) => setSynop({ lazyGrid: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingSynopStrongGrid')" :options="onOff" :model-value="synop.strongGrid" setting="strong-grid" @update:model-value="(v) => setSynop({ strongGrid: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingSynopFlicker')" :options="onOff" :model-value="synop.flicker" setting="synop-flicker" @update:model-value="(v) => setSynop({ flicker: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingSynopLockX')" :options="onOff" :model-value="synop.lockHorizontal" setting="lock-x" @update:model-value="(v) => setSynop({ lockHorizontal: Boolean(v), lockVertical: false })" />
        <SettingsRow :label="t('lblSettingSynopLockY')" :options="onOff" :model-value="synop.lockVertical" setting="lock-y" @update:model-value="(v) => setSynop({ lockVertical: Boolean(v), lockHorizontal: false })" />

        <div class="slider">
          <div class="slider__head">
            <span>{{ t('lblSettingStrongAttenuation') }}</span>
            <strong>{{ Math.round(synop.strongEyeContrastFactor * 100) }}%</strong>
          </div>
          <input type="range" min="10" max="100" step="5" data-setting="synop-strong" :value="Math.round(synop.strongEyeContrastFactor * 100)" @input="setStrongBalance('synop', ($event.target as HTMLInputElement).value)">
        </div>

        <div class="slider">
          <div class="slider__head"><span>{{ t('lblSettingLeftColor') }}</span><strong>{{ hardware.synopCalibrators.r }}</strong></div>
          <input type="range" min="0" max="255" data-setting="synop-calib-r" :value="hardware.synopCalibrators.r" @input="setCalibration('synop', 'r', ($event.target as HTMLInputElement).value)">
        </div>
        <div class="slider">
          <div class="slider__head"><span>{{ t('lblSettingRightColor') }} G</span><strong>{{ hardware.synopCalibrators.g }}</strong></div>
          <input type="range" min="0" max="255" data-setting="synop-calib-g" :value="hardware.synopCalibrators.g" @input="setCalibration('synop', 'g', ($event.target as HTMLInputElement).value)">
        </div>
        <div class="slider">
          <div class="slider__head"><span>{{ t('lblSettingRightColor') }} B</span><strong>{{ hardware.synopCalibrators.b }}</strong></div>
          <input type="range" min="0" max="255" data-setting="synop-calib-b" :value="hardware.synopCalibrators.b" @input="setCalibration('synop', 'b', ($event.target as HTMLInputElement).value)">
        </div>
      </template>

      <!-- RDS -->
      <template v-else>
        <h3 class="panel__group">{{ t('lblSettingGroup6') }}</h3>
        <SettingsRow :label="t('lblSettingRdsStartDisparity')" :options="disparities" :model-value="rds.startDisparity" setting="rds-disparity" @update:model-value="(v) => setRds({ startDisparity: Number(v) })" />
        <SettingsRow :label="t('lblSettingRdsDotSize')" :options="dotSizes" :model-value="rds.dotSize" setting="rds-dot" @update:model-value="(v) => setRds({ dotSize: Number(v) as 2 | 4 | 6 })" />
        <SettingsRow :label="t('lblSettingRdsDensity')" :options="densities" :model-value="rds.density" setting="rds-density" @update:model-value="(v) => setRds({ density: Number(v) as 0.35 | 0.5 | 0.65 })" />
        <SettingsRow :label="t('lblSettingRdsAutonext')" :options="onOff" :model-value="rds.autoAdvance" setting="rds-auto-next" @update:model-value="(v) => setRds({ autoAdvance: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingRdsDynamic')" :options="onOff" :model-value="rds.dynamic" setting="rds-dynamic" @update:model-value="(v) => setRds({ dynamic: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingRdsRandomizeVertical')" :options="onOff" :model-value="rds.randomizeVertical" setting="rds-randomize" @update:model-value="(v) => setRds({ randomizeVertical: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingRdsFloating')" :options="onOff" :model-value="rds.floating" setting="rds-floating" @update:model-value="(v) => setRds({ floating: Boolean(v) })" />
        <SettingsRow v-if="rds.floating" :label="t('lblSettingRdsFloatSpeed')" :options="floatSpeeds" :model-value="rds.floatSpeed" setting="rds-float-speed" @update:model-value="(v) => setRds({ floatSpeed: v as SettingsV2['rds']['floatSpeed'] })" />
        <SettingsRow :label="t('lblSettingRdsPermanentCross')" :options="onOff" :model-value="rds.permanentCross" setting="rds-cross" @update:model-value="(v) => setRds({ permanentCross: Boolean(v) })" />
        <SettingsRow :label="t('lblSettingLimit')" :options="rdsLimits" :model-value="rds.sessionLimit" setting="rds-session-limit" @update:model-value="(v) => setRds({ sessionLimit: Number(v) })" />
      </template>
    </div>

    <footer class="panel__footer">
      <button id="settings-ok" type="button" class="panel__ok" @click="session.closeOverlay()">OK</button>
    </footer>
  </section>
</template>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  width: min(560px, 94vw);
  max-height: 88vh;
  border-radius: 18px;
  background: #1a2230;
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
  overflow: hidden;
  transition: opacity 0.25s ease;
}

.panel--translucent {
  opacity: 0.35;
}

.panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
}

.panel__title {
  margin: 0;
  font-size: 17px;
  color: #3b90ff;
}

.panel__close {
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 50%;
  background: #263042;
  color: #f1f3f9;
  cursor: pointer;
}

.panel__tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin: 0 18px;
  padding: 4px;
  border-radius: 10px;
  background: #141b27;
}

.panel__tab {
  padding: 8px 6px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #9aa7b8;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.panel__tab--active {
  background: #263042;
  color: #ffffff;
}

.panel__body {
  padding: 8px 18px 16px;
  overflow-y: auto;
}

.panel__group {
  margin: 16px 0 4px;
  font-size: 12px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #6b7a90;
}

.presets {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  margin: 8px 0;
}

.preset {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: #212b3c;
  color: #e6ecf5;
  text-align: left;
  cursor: pointer;
}

.preset--active {
  border-color: #3b90ff;
  box-shadow: inset 0 0 0 1px #3b90ff;
}

.preset__title {
  font-size: 12px;
  font-weight: 700;
}

.preset__desc {
  font-size: 10px;
  color: #93a0b3;
}

.slider {
  padding: 8px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}

.slider__head {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 600;
  color: #d7deea;
  margin-bottom: 6px;
}

.slider input {
  width: 100%;
}

.panel__fusion {
  width: 100%;
  margin-top: 12px;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid rgba(59, 144, 255, 0.4);
  background: rgba(59, 144, 255, 0.12);
  color: #8fc0ff;
  font-weight: 700;
  font-size: 12px;
  cursor: pointer;
}

.panel__fusion--active {
  border-color: #eab308;
  background: rgba(234, 179, 8, 0.14);
  color: #f3cd58;
}

.panel__footer {
  padding: 12px 18px 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.panel__ok {
  width: 100%;
  padding: 11px;
  border: none;
  border-radius: 10px;
  background: #2a3446;
  color: #ffffff;
  font-weight: 700;
  cursor: pointer;
}
</style>
