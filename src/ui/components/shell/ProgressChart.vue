<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ChartModel } from '../../../core/dashboard/progress-series'

defineProps<{ model: ChartModel }>()
const { t } = useI18n()
</script>

<template>
  <div class="chart">
    <span v-if="model.empty" class="chart__empty">{{ t('chartPlaceholder') }}</span>
    <svg v-else :viewBox="`0 0 ${model.width} ${model.height}`" preserveAspectRatio="none" class="chart__svg">
      <defs>
        <linearGradient id="chart-gradient" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#3b90ff" />
          <stop offset="100%" stop-color="#22c55e" />
        </linearGradient>
      </defs>
      <line :x1="model.leftMargin" :y1="model.topMargin" :x2="model.width - model.rightMargin" :y2="model.topMargin" stroke="rgba(255,255,255,0.05)" stroke-dasharray="2,2" />
      <line :x1="model.leftMargin" :y1="model.height - model.bottomMargin" :x2="model.width - model.rightMargin" :y2="model.height - model.bottomMargin" stroke="rgba(255,255,255,0.05)" stroke-dasharray="2,2" />
      <text :x="model.leftMargin - 6" :y="model.topMargin + 4" fill="rgba(255,255,255,0.35)" font-size="9" text-anchor="end">{{ model.topLabel }}</text>
      <text :x="model.leftMargin - 6" :y="model.height - model.bottomMargin + 3" fill="rgba(255,255,255,0.35)" font-size="9" text-anchor="end">{{ model.bottomLabel }}</text>
      <polyline
        :points="model.points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')"
        fill="none"
        stroke="url(#chart-gradient)"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <circle
        v-for="(point, index) in model.points"
        :key="index"
        :cx="point.x"
        :cy="point.y"
        r="3"
        fill="#22c55e"
        stroke="#1c2331"
        stroke-width="1.5"
      />
    </svg>
  </div>
</template>

<style scoped>
.chart {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 130px;
  padding: 6px;
  border-radius: 12px;
  background: #151d29;
}

.chart__empty {
  font-size: 11px;
  color: #8e8e93;
  text-align: center;
  line-height: 1.5;
  padding: 0 14px;
}

.chart__svg {
  width: 100%;
  height: 130px;
  display: block;
  overflow: visible;
}
</style>
