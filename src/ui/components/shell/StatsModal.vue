<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { useDashboard } from '../../../app/useDashboard'
import type { ChartKind } from '../../../core/dashboard/progress-series'
import ProgressChart from './ProgressChart.vue'

const session = useSession()
const dashboard = useDashboard()
const { t, locale } = useI18n()

const tab = ref<ChartKind>('gabor')
const newName = ref('')
const message = ref('')
const deleteArmed = ref(false)
const clearArmed = ref(false)
const importInput = ref<HTMLInputElement | null>(null)

const tabs: { id: ChartKind; label: string }[] = [
  { id: 'gabor', label: 'tabGabor' },
  { id: 'rds', label: 'tabRDS' },
  { id: 'synop', label: 'tabSynop' },
]

const chart = computed(() => dashboard.chart(tab.value).value)
const legendKey = computed(() =>
  tab.value === 'gabor' ? 'chartLegend' : tab.value === 'rds' ? 'rdsChartLegend' : 'synopChartLegend'
)

const modeLabel = (protocol: string): string => {
  const key = `lblCompactPreset${protocol.charAt(0).toUpperCase()}${protocol.slice(1)}`
  return t(key) || protocol
}

const dateLabel = (timestamp: number): string =>
  new Date(timestamp).toLocaleString(locale.value === 'ru' ? 'ru-RU' : 'en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

const list = computed(() => {
  const filtered = dashboard.sessions.value.filter((entry) =>
    tab.value === 'gabor'
      ? entry.protocol !== 'rds' && entry.protocol !== 'synoptophore'
      : entry.protocol === tab.value
  )

  return filtered.slice(0, 10).map((entry, index) => {
    const record = entry as Record<string, unknown>
    const eye = record.lazyEyeSide === 'right' ? t('optSideRight') : t('optSideLeft')
    const title = `#${index + 1} · ${dateLabel(entry.timestamp)} · ${modeLabel(entry.protocol)}`

    if (tab.value === 'synop') {
      const x = Number(record.synopTargetX ?? 0)
      const y = Number(record.synopTargetY ?? 0)
      const start = Number(record.synopStartDistance ?? 1) || 1
      const percent = Math.max(0, Math.min(100, Math.round(100 * (1 - Math.hypot(x, y) / start))))
      const outcome = record.synopOutcome === 'success'
        ? t('synopSuccessOutcome')
        : t('synopSlipOutcome', { current: Math.round(Math.hypot(x, y)), percent })
      return {
        title,
        line1: t('synopLeaderboardStats', {
          signX: x >= 0 ? '+' : '-', x: Math.abs(x), pdX: (Math.abs(x) / 16).toFixed(2),
          signY: y >= 0 ? '+' : '-', y: Math.abs(y), pdY: (Math.abs(y) / 16).toFixed(2),
        }),
        line2: outcome,
      }
    }

    if (tab.value === 'rds') {
      return {
        title,
        line1: t('rdsLeaderboardStats', {
          score: record.score, total: record.total, level: record.level, disparity: record.rdsDisparity ?? 4,
        }),
        line2: t('rdsLeaderboardDetails', {
          size: record.rdsDotSize ?? 4,
          density: Math.round(Number(record.rdsDensity ?? 0.5) * 100),
        }),
      }
    }

    const speed = record.speed === 'adaptive' ? t('unitMsAdaptive') : `${record.speed}${t('unitMs')}`
    return {
      title,
      line1: t('gaborLeaderboardStats', {
        score: record.score, total: record.total, level: record.level, contrast: record.contrast, eye,
      }),
      line2: t('gaborLeaderboardDetails', { speed, balance: `${record.balance}%` }),
    }
  })
})

function addProfile(): void {
  const result = dashboard.addProfile(newName.value)
  if (result === 'ok') {
    newName.value = ''
    message.value = ''
    return
  }
  message.value = result === 'empty' ? t('msgEmptyName') : t('msgProfileExists', { name: newName.value.trim() })
}

function deleteProfile(): void {
  if (!deleteArmed.value) {
    deleteArmed.value = true
    return
  }
  const result = dashboard.deleteProfile()
  deleteArmed.value = false
  if (result === 'last') message.value = t('msgCannotDeleteLast')
}

function clearHistory(): void {
  if (!clearArmed.value) {
    clearArmed.value = true
    return
  }
  dashboard.clearHistory()
  clearArmed.value = false
}

function exportCsv(): void {
  const csv = dashboard.exportCsv(modeLabel)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  const profile = dashboard.profiles.value.find((entry) => entry.id === dashboard.activeProfileId.value)
  const safeName = (profile?.name ?? 'Patient').replace(/[^a-z0-9]/gi, '_')
  link.download = `gabor_progress_${safeName}.csv`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(link.href)
}

function pickFile(): void {
  importInput.value?.click()
}

async function onFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const count = dashboard.importCsv(await file.text())
  message.value = count > 0 ? t('msgImportSuccess', { count }) : t('msgImportError')
  input.value = ''
}

onMounted(() => dashboard.init(t('defaultPatientName')))
</script>

<template>
  <section id="shell-stats-modal" class="dash" role="dialog" aria-modal="true" :aria-label="t('statsTitle')">
    <header class="dash__header">
      <h2 class="dash__title">{{ t('statsTitle') }}</h2>
      <button id="shell-stats-close" type="button" class="dash__close" :aria-label="t('btnClose')" @click="session.closeOverlay()">✕</button>
    </header>

    <div class="dash__body">
      <div class="dash__row">
        <label class="dash__label" for="dash-profile">{{ t('lblActiveProfile') }}</label>
        <select
          id="dash-profile"
          class="dash__select"
          :value="dashboard.activeProfileId.value ?? ''"
          @change="dashboard.selectProfile(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="profile in dashboard.profiles.value" :key="profile.id" :value="profile.id">{{ profile.name }}</option>
        </select>
      </div>

      <div class="dash__row">
        <input
          id="dash-name"
          v-model="newName"
          class="dash__input"
          type="text"
          :placeholder="t('placeholderNewProfile')"
          @keydown.enter="addProfile"
        >
        <button id="dash-add" type="button" class="dash__btn dash__btn--blue" @click="addProfile">{{ t('btnAddProfile') }}</button>
        <button
          id="dash-delete"
          type="button"
          class="dash__btn dash__btn--red"
          @click="deleteProfile"
        >{{ deleteArmed ? t('confirmYes') : t('btnDeleteProfile') }}</button>
      </div>

      <div class="dash__row">
        <button id="dash-export" type="button" class="dash__btn dash__btn--green" @click="exportCsv">{{ t('btnExportCSV') }}</button>
        <button id="dash-import" type="button" class="dash__btn dash__btn--blue" @click="pickFile">{{ t('btnImportCSV') }}</button>
        <input ref="importInput" id="dash-import-file" type="file" accept=".csv" class="dash__file" @change="onFile">
        <button
          id="dash-clear"
          type="button"
          class="dash__btn dash__btn--red"
          @click="clearHistory"
        >{{ clearArmed ? t('confirmYes') : t('btnClearHistory') }}</button>
      </div>

      <p v-if="message" id="dash-message" class="dash__message">{{ message }}</p>

      <nav class="dash__tabs">
        <button
          v-for="item in tabs"
          :key="item.id"
          type="button"
          class="dash__tab"
          :class="{ 'dash__tab--active': tab === item.id }"
          :data-dash-tab="item.id"
          @click="tab = item.id"
        >{{ t(item.label) }}</button>
      </nav>

      <div id="dash-chart">
        <ProgressChart :model="chart" />
      </div>
      <div class="dash__legend" v-html="t(legendKey)" />

      <ul class="dash__list">
        <li v-if="list.length === 0" class="dash__empty">{{ t('noHistory') }}</li>
        <li v-for="row in list" :key="row.title" class="dash__item">
          <div class="dash__item-title">{{ row.title }}</div>
          <div class="dash__item-line" v-html="row.line1" />
          <div class="dash__item-line dash__item-line--muted" v-html="row.line2" />
        </li>
      </ul>
    </div>

    <footer class="dash__footer">
      <button id="shell-stats-ok" type="button" class="dash__ok" @click="session.closeOverlay()">OK</button>
    </footer>
  </section>
</template>

<style scoped>
.dash {
  display: flex;
  flex-direction: column;
  width: min(560px, 94vw);
  max-height: 88vh;
  border-radius: 18px;
  background: #1a2230;
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
  overflow: hidden;
}

.dash__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
}

.dash__title {
  margin: 0;
  font-size: 17px;
  color: #3b90ff;
}

.dash__close {
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 50%;
  background: #263042;
  color: #f1f3f9;
  cursor: pointer;
}

.dash__body {
  padding: 4px 18px 16px;
  overflow-y: auto;
}

.dash__row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
}

.dash__label {
  font-size: 12px;
  font-weight: 600;
  color: #d7deea;
  white-space: nowrap;
}

.dash__select,
.dash__input {
  flex: 1;
  min-width: 0;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #141b27;
  color: #e6ecf5;
  font-size: 12px;
}

.dash__btn {
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #232c3d;
  color: #d7deea;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.dash__btn--green { color: #22c55e; border-color: rgba(34, 197, 94, 0.3); }
.dash__btn--red { color: #ef4444; border-color: rgba(239, 68, 68, 0.3); }
.dash__btn--blue { color: #6fa8ff; border-color: rgba(59, 144, 255, 0.3); }

.dash__file {
  display: none;
}

.dash__message {
  margin: 4px 0 8px;
  font-size: 11px;
  color: #eab308;
}

.dash__tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  padding: 4px;
  margin: 8px 0;
  border-radius: 10px;
  background: #141b27;
}

.dash__tab {
  padding: 8px 4px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #9aa7b8;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.dash__tab--active {
  background: #263042;
  color: #ffffff;
}

.dash__legend {
  margin: 8px 0;
  font-size: 10px;
  color: #8e8e93;
  line-height: 1.4;
}

.dash__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.dash__empty {
  padding: 14px 0;
  text-align: center;
  font-size: 12px;
  color: #8e8e93;
}

.dash__item {
  padding: 8px 10px;
  border-radius: 10px;
  background: #151d29;
  border: 1px solid rgba(255, 255, 255, 0.04);
}

.dash__item-title {
  font-size: 10px;
  font-weight: 700;
  color: #6b7a90;
}

.dash__item-line {
  font-size: 12px;
  color: #e6ecf5;
  margin-top: 2px;
}

.dash__item-line--muted {
  font-size: 10px;
  color: #93a0b3;
}

.dash__footer {
  padding: 12px 18px 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.dash__ok {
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


