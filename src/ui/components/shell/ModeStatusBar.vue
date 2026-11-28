<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { snapshot, settings } = session
const { t } = useI18n()

const modeLabel = computed(() => {
  const preset = settings.value.gabor.preset
  const key = `lblCompactPreset${preset.charAt(0).toUpperCase()}${preset.slice(1)}`
  return t(key) || preset
})

const speedLabel = computed(() =>
  t('statusBarUnitSeconds', { seconds: snapshot.value.flashDurationMs })
)
</script>

<template>
  <div id="shell-status" class="status">
    <span>{{ t('lblActiveMode') }}: <strong>{{ modeLabel }}</strong></span>
    <span>{{ t('lblActiveSpeed') }}: <strong>{{ speedLabel }}</strong></span>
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

.status strong {
  color: #3b90ff;
  font-weight: 700;
}
</style>

