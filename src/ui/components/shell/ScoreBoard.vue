<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { snapshot } = session
const { t } = useI18n()

const timerText = computed(() => {
  const seconds = session.timerRemaining.value
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  const rest = (seconds % 60).toString().padStart(2, '0')
  return `${minutes}:${rest}`
})

const timerVisible = computed(() => session.settings.value.gabor.timerLimitMinutes > 0)
</script>

<template>
  <section id="shell-score" class="score" aria-live="polite" aria-atomic="true">
    <div v-if="snapshot.mode === 'synoptophore'" class="score__line">
      {{ t('lblPrismDeviation') }}
    </div>
    <div v-else class="score__line">
      {{ t('correctLabel') }}: <strong>{{ snapshot.score }}</strong> /
      {{ t('totalLabel') }}: <strong>{{ snapshot.total }}</strong>
    </div>

    <div class="score__badges">
      <template v-if="snapshot.mode === 'gabor'">
        <span class="score__badge score__badge--success">
          {{ t('stage') }}: <strong>{{ snapshot.level }}</strong>/5
        </span>
        <span class="score__badge score__badge--info">
          {{ t('contrast') }}: <strong>{{ Math.round(snapshot.contrast * 100) }}</strong>%
        </span>
        <span class="score__badge score__badge--warning">🔥 <strong>{{ snapshot.streak }}</strong></span>
      </template>

      <template v-else-if="snapshot.mode === 'rds'">
        <span class="score__badge score__badge--success">
          {{ t('stage') }}: <strong>{{ snapshot.level }}</strong>/5
        </span>
        <span class="score__badge score__badge--info">
          {{ t('lblActiveDepth') }}: <strong>{{ snapshot.disparity }}</strong>px
        </span>
        <span class="score__badge score__badge--warning">🔥 <strong>{{ snapshot.streak }}</strong></span>
      </template>

      <template v-else>
        <span class="score__badge score__badge--info">
          X: <strong>{{ snapshot.targetX }}</strong>px
        </span>
        <span class="score__badge score__badge--danger">
          Y: <strong>{{ snapshot.targetY }}</strong>px
        </span>
        <span class="score__badge score__badge--warning">🏆 <strong>{{ snapshot.score }}</strong></span>
      </template>

      <span v-if="timerVisible" id="shell-timer" class="score__badge score__badge--danger">
        🍅 <strong>{{ timerText }}</strong>
      </span>
    </div>
  </section>
</template>

<style scoped>
.score {
  padding: 10px 14px;
  border-radius: 12px;
  background: #1c2331;
  border: 1px solid rgba(255, 255, 255, 0.05);
  text-align: center;
}

.score__line {
  font-size: 14px;
  font-weight: 600;
  color: #e6ecf5;
}

.score__badges {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.score__badge {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  border: 1px solid transparent;
}

.score__badge--success {
  color: #22c55e;
  background: rgba(34, 197, 94, 0.12);
  border-color: rgba(34, 197, 94, 0.35);
}

.score__badge--info {
  color: #3b90ff;
  background: rgba(59, 144, 255, 0.12);
  border-color: rgba(59, 144, 255, 0.35);
}

.score__badge--warning {
  color: #eab308;
  background: rgba(234, 179, 8, 0.12);
  border-color: rgba(234, 179, 8, 0.35);
}

.score__badge--danger {
  color: #ef4444;
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.35);
}
</style>
