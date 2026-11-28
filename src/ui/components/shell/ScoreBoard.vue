<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { snapshot } = session
const { t } = useI18n()
</script>

<template>
  <section id="shell-score" class="score" aria-live="polite" aria-atomic="true">
    <div class="score__line">
      {{ t('correctLabel') }}: <strong>{{ snapshot.score }}</strong> /
      {{ t('totalLabel') }}: <strong>{{ snapshot.total }}</strong>
    </div>
    <div class="score__badges">
      <span class="score__badge score__badge--success">
        {{ t('stage') }}: <strong>{{ snapshot.level }}</strong>/5
      </span>
      <span class="score__badge score__badge--info">
        {{ t('contrast') }}: <strong>{{ Math.round(snapshot.contrast * 100) }}</strong>%
      </span>
      <span class="score__badge score__badge--warning">
        🔥 <strong>{{ snapshot.streak }}</strong>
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
</style>
