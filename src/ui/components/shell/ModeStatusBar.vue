<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { snapshot, settings, hintKey } = session
const { t } = useI18n()

const modeLabel = computed(() => {
  if (snapshot.value.mode === 'gabor') {
    const preset = settings.value.gabor.preset
    const key = `lblCompactPreset${preset.charAt(0).toUpperCase()}${preset.slice(1)}`
    return t(key) || preset
  }
  return snapshot.value.mode === 'rds'
    ? t('lblCompactPresetRds')
    : t('lblCompactPresetSynoptophore')
})

const speedLabel = computed(() => {
  if (snapshot.value.mode === 'gabor') {
    return t('statusBarUnitSeconds', { seconds: snapshot.value.flashDurationMs })
  }
  if (snapshot.value.mode === 'rds') {
    return t('statusBarRdsSpeed', {
      size: settings.value.rds.dotSize,
      density: Math.round(settings.value.rds.density * 100),
    })
  }
  return t('statusBarSynopSpeed', { seconds: (settings.value.synop.pullSpeed / 1000).toFixed(1) })
})
</script>

<template>
  <div id="shell-status" class="status" :class="{ 'status--hint': hintKey }">
    <span v-if="hintKey" id="shell-hint">{{ t(hintKey) }}</span>
    <template v-else>
      <span>{{ t('lblActiveMode') }}: <strong>{{ modeLabel }}</strong></span>
      <span>{{ t('lblActiveSpeed') }}: <strong>{{ speedLabel }}</strong></span>
    </template>
  </div>
</template>

<style scoped>
.status {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  width: min(54vh, 88vw);
  font-size: 11px;
  color: #8e8e93;
}

.status--hint {
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
  color: #8fc0ff;
}

.status strong {
  color: #3b90ff;
  font-weight: 700;
}
</style>

