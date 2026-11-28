<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { useDashboard } from '../../../app/useDashboard'
import type { ChartKind } from '../../../core/dashboard/progress-series'
import type { GaborSession, RdsSession, SynoptophoreSession } from '../../../core/types/sessions'
import {
  renderProgressChart,
  renderRdsProgressChart,
  renderSynopProgressChart,
  pixelsToPrismDiopters,
} from '../../charts/progress-chart'
import {
  updateLeaderboard,
  updateRdsLeaderboard,
  updateSynopLeaderboard,
  type Translator,
} from '../../dashboard/leaderboard'
import { parseEmoji } from '../../theme/twemoji'

const session = useSession()
const dashboard = useDashboard()
const { t, locale } = useI18n()

const translate: Translator = (key, named) => t(key, named as Record<string, unknown>)

const tab = ref<ChartKind>('gabor')
const newName = ref('')
const importInput = ref<HTMLInputElement | null>(null)

/** Containers are filled imperatively: the reference renders innerHTML too. */
const root = ref<HTMLElement | null>(null)
const gaborChart = ref<HTMLElement | null>(null)
const synopChart = ref<HTMLElement | null>(null)
const rdsChart = ref<HTMLElement | null>(null)
const gaborList = ref<HTMLElement | null>(null)
const synopList = ref<HTMLElement | null>(null)
const rdsList = ref<HTMLElement | null>(null)

const isOpen = ref(false)

/** Same split as `DataRepository` in the reference controller. */
const gaborSessions = computed(
  () =>
    dashboard.sessions.value.filter(
      (entry) => entry.protocol !== 'synoptophore' && entry.protocol !== 'rds'
    ) as GaborSession[]
)
const synopSessions = computed(
  () => dashboard.sessions.value.filter((entry) => entry.protocol === 'synoptophore') as SynoptophoreSession[]
)
const rdsSessions = computed(
  () => dashboard.sessions.value.filter((entry) => entry.protocol === 'rds') as RdsSession[]
)

/** The chart values of each modality; geometry stays inside the renderer. */
function renderAll(): void {
  if (gaborChart.value) {
    renderProgressChart(
      gaborChart.value,
      gaborSessions.value.map((entry) => ({ value: entry.contrast })),
      t('chartPlaceholder')
    )
  }
  if (synopChart.value) {
    renderSynopProgressChart(
      synopChart.value,
      synopSessions.value.map((entry) => ({
        value: pixelsToPrismDiopters(Math.sqrt((entry.synopTargetX ?? 0) ** 2 + (entry.synopTargetY ?? 0) ** 2)),
      })),
      t('chartPlaceholder')
    )
  }
  if (rdsChart.value) {
    renderRdsProgressChart(
      rdsChart.value,
      rdsSessions.value.map((entry) => ({ value: entry.rdsDisparity ?? 4 })),
      t('chartPlaceholder')
    )
  }

  updateLeaderboard(gaborList.value, gaborSessions.value, translate, locale.value)
  updateSynopLeaderboard(synopList.value, synopSessions.value, translate, locale.value)
  updateRdsLeaderboard(rdsList.value, rdsSessions.value, translate, locale.value)
}

/** Focus cycle of `main:src/ui/modal.ts → openModal`. */
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

onMounted(async () => {
  dashboard.init(t('defaultPatientName'))
  await nextTick()
  renderAll()

  // Flush the closed style first so the entrance transition runs, like the
  // reference's click-time `modal-open` swap (Task 3 precedent).
  void root.value?.offsetWidth
  isOpen.value = true
  await nextTick()
  parseEmoji(root.value)

  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  root.value?.focus()
  window.setTimeout(() => {
    const focusable = Array.from(root.value?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
      (element) => element.offsetWidth > 0 && element.offsetHeight > 0
    )
    focusable[0]?.focus()
  }, 50)
})

/** Profile CRUD, import and purge all refresh `sessions`, which redraws both blocks. */
watch([gaborSessions, synopSessions, rdsSessions, locale], renderAll, { flush: 'post' })

/** `main:DashboardController.refreshStatsUI` reset the running session on a profile swap. */
function resetRunningSession(): void {
  session.setMode(session.mode.value)
}

/** Two-way bridge: the select must follow the active profile after a deletion. */
const activeProfile = computed({
  get: () => dashboard.activeProfileId.value ?? '',
  set: (id: string) => {
    dashboard.selectProfile(id)
    resetRunningSession()
  },
})

/**
 * Profile creation of `main:src/controller/dashboard.ts`: both refusals are spoken,
 * they were silent in the previous shell.
 */
async function addProfile(): Promise<void> {
  const result = dashboard.addProfile(newName.value)
  if (result === 'empty') {
    session.showAlert(t('titleWarning'), t('msgEmptyName'))
    return
  }
  if (result === 'exists') {
    session.showAlert(t('titleWarning'), t('msgProfileExists', { name: newName.value.trim() }))
    return
  }
  newName.value = ''
  resetRunningSession()
}

/** The reference refuses the last profile before it asks, and asks before it deletes. */
async function deleteProfile(): Promise<void> {
  const active = dashboard.profiles.value.find((entry) => entry.id === dashboard.activeProfileId.value)
  if (!active) return
  if (dashboard.profiles.value.length <= 1) {
    session.showAlert(t('titleWarning'), t('msgCannotDeleteLast'))
    return
  }

  const confirmed = await session.askConfirm(
    t('titleDanger'),
    t('msgConfirmDelete', { name: active.name }),
    t('confirmYes'),
    t('confirmNo')
  )
  if (!confirmed) return
  if (dashboard.deleteProfile() === 'ok') resetRunningSession()
}

async function clearHistory(): Promise<void> {
  const confirmed = await session.askConfirm(
    t('titleDanger'),
    t('msgConfirmClear'),
    t('confirmYes'),
    t('confirmNo')
  )
  if (!confirmed) return
  dashboard.clearHistory()
  resetRunningSession()
}

/** `main` used the compact preset label in the Mode column. */
function modeLabel(protocol: string): string {
  const key = `lblCompactPreset${protocol.charAt(0).toUpperCase()}${protocol.slice(1)}`
  return t(key) || protocol
}

function exportCsv(): void {
  if (dashboard.sessions.value.length === 0) return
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
  const text = await file.text()
  input.value = ''

  // `main:parseAndImportCSV`: parse first, ask `msgImportConfirm`, and write only on
  // Yes. Importing adds sessions to the active patient's record, so the refusal path
  // must not touch the repository at all.
  const preview = dashboard.previewCsv(text)
  if (preview.error) {
    session.showAlert(t('titleWarning'), t('msgImportError'))
    return
  }

  const profile = dashboard.profiles.value.find((entry) => entry.id === dashboard.activeProfileId.value)
  const confirmed = await session.askConfirm(
    t('titleImportConfirm'),
    t('msgImportConfirm', { count: preview.sessions.length, name: profile?.name ?? 'Patient' }),
    t('confirmYes'),
    t('confirmNo')
  )
  if (!confirmed) return

  const { imported } = dashboard.applyImport(preview.sessions)
  session.showAlert(t('titleImportConfirm'), t('msgImportSuccess', { count: imported }))
}
</script>

<template>
  <div
    id="stats-modal"
    ref="root"
    class="modal"
    :class="{ 'modal-open': isOpen }"
    role="dialog"
    aria-modal="true"
    aria-labelledby="statsTitle"
    tabindex="-1"
  >
    <div class="modal-content">
      <h2 id="statsTitle" data-i18n="statsTitle">{{ t('statsTitle') }}</h2>
      <div class="modal-scroll-body" tabindex="0">

        <!-- Profile Selector Row -->
        <div class="settings-row u-mt-xs">
          <label data-i18n="lblActiveProfile" for="select-active-profile">{{ t('lblActiveProfile') }}</label>
          <select
            id="select-active-profile"
            class="profile-select"
            v-model="activeProfile"
          >
            <option
              v-for="profile in dashboard.profiles.value"
              :key="profile.id"
              :value="profile.id"
            >{{ profile.name }}</option>
          </select>
        </div>

        <!-- New Profile Input & Add Form (Systemic HTML5 keypress submission) -->
        <form id="form-add-profile" class="profile-form" @submit.prevent="addProfile">
          <!-- New Profile Input Row -->
          <div class="settings-row profile-input-row">
            <input
              id="input-new-profile"
              v-model="newName"
              type="text"
              class="dash-input"
              data-i18n-placeholder="placeholderNewProfile"
              aria-label="New Patient Profile Name"
              :placeholder="t('placeholderNewProfile')"
            >
          </div>

          <!-- Profile Management Buttons Grid -->
          <div class="profile-btn-group">
            <button type="submit" id="btn-add-profile" class="dash-btn btn-ghost-blue" data-i18n="btnAddProfile">{{ t('btnAddProfile') }}</button>
            <button type="button" id="btn-delete-profile" class="dash-btn btn-ghost-red" data-i18n="btnDeleteProfile" @click="deleteProfile">{{ t('btnDeleteProfile') }}</button>
          </div>
        </form>

        <!-- Global Database Backup/Restore & Wipe Grid (Profile Level Actions) -->
        <div class="db-actions-group">
          <button type="button" id="btn-export-csv" class="dash-btn btn-ghost-green" data-i18n="btnExportCSV" @click="exportCsv">{{ t('btnExportCSV') }}</button>
          <button type="button" id="btn-import-csv" class="dash-btn btn-ghost-blue" data-i18n="btnImportCSV" @click="pickFile">{{ t('btnImportCSV') }}</button>
          <input ref="importInput" type="file" id="input-import-csv" accept=".csv" aria-label="Import CSV" style="display: none;" @change="onFile">
          <button type="button" id="btn-clear-history" class="dash-btn btn-ghost-red" data-i18n="btnClearHistory" @click="clearHistory">{{ t('btnClearHistory') }}</button>
        </div>

        <!-- Symmetrical Divider separating Global Profile Actions from Analytics -->
        <hr class="dashed-divider" aria-hidden="true">

        <!-- Symmetrical Tab Segmented Pill Control (3-Tab config) -->
        <nav id="stats-tab-bar" class="modal-tab-bar" aria-label="Statistics Categories">
          <button type="button" id="tab-gabor" class="tab-btn" :class="{ active: tab === 'gabor' }" @click="tab = 'gabor'">
            <span class="tab-btn-icon">🧿</span>
            <span class="tab-btn-text" data-i18n="tabGabor">{{ t('tabGabor') }}</span>
          </button>
          <button type="button" id="tab-synop" class="tab-btn" :class="{ active: tab === 'synop' }" @click="tab = 'synop'">
            <span class="tab-btn-icon">🧲</span>
            <span class="tab-btn-text" data-i18n="tabSynop">{{ t('tabSynop') }}</span>
          </button>
          <button type="button" id="tab-rds" class="tab-btn" :class="{ active: tab === 'rds' }" @click="tab = 'rds'">
            <span class="tab-btn-icon">🧊</span>
            <span class="tab-btn-text" data-i18n="tabRDS">{{ t('tabRDS') }}</span>
          </button>
        </nav>

        <!-- Gabor Sensory Training Viewport -->
        <div id="tab-gabor-content" role="region" aria-label="Gabor Training History" :style="{ display: tab === 'gabor' ? 'block' : 'none' }">
          <!-- Procedural SVG Progress Chart -->
          <div ref="gaborChart" id="progress-chart-container" class="chart-card" aria-hidden="true"></div>

          <!-- Progress Chart Descriptive Legend Info -->
          <div class="chart-legend-wrapper">
            <span data-i18n-html="chartLegend" style="font-size: 11px; color: #8e8e93; font-weight: 300; letter-spacing: 0.2px;" v-html="t('chartLegend')"></span>
          </div>

          <!-- Chronological Sessions List -->
          <div class="leaderboard-container" tabindex="0">
            <ul ref="gaborList" id="leaderboard-list" class="leaderboard-list" aria-label="Gabor Sessions List"></ul>
          </div>
        </div>

        <!-- Synoptophore Motor Vergence Viewport -->
        <div id="tab-tab-synop-content" role="region" aria-label="Synoptophore Training History" :style="{ display: tab === 'synop' ? 'block' : 'none' }">
          <!-- Procedural SVG Synop Deviation Chart -->
          <div ref="synopChart" id="synop-chart-container" class="chart-card" aria-hidden="true"></div>

          <!-- Progress Chart Descriptive Legend Info for Synoptophore -->
          <div class="chart-legend-wrapper">
            <span data-i18n-html="synopChartLegend" style="font-size: 11px; color: #8e8e93; font-weight: 300; letter-spacing: 0.2px;" v-html="t('synopChartLegend')"></span>
          </div>

          <!-- Chronological Synoptophore Sessions List -->
          <div class="leaderboard-container" tabindex="0">
            <ul ref="synopList" id="leaderboard-list-synop" class="leaderboard-list" aria-label="Synoptophore Sessions List"></ul>
          </div>
        </div>

        <!-- Stereopsis Training Viewport -->
        <div id="tab-rds-content" role="region" aria-label="Stereogram Training History" :style="{ display: tab === 'rds' ? 'block' : 'none' }">
          <!-- Procedural SVG Stereopsis Progress Chart -->
          <div ref="rdsChart" id="rds-chart-container" class="chart-card" aria-hidden="true"></div>

          <!-- Progress Chart Descriptive Legend Info for RDS -->
          <div class="chart-legend-wrapper">
            <span data-i18n-html="rdsChartLegend" style="font-size: 11px; color: #8e8e93; font-weight: 300; letter-spacing: 0.2px;" v-html="t('rdsChartLegend')"></span>
          </div>

          <!-- Chronological RDS Sessions List -->
          <div class="leaderboard-container" tabindex="0">
            <ul ref="rdsList" id="leaderboard-list-rds" class="leaderboard-list" aria-label="Stereogram Sessions List"></ul>
          </div>
        </div>

      </div> <!-- End modal-scroll-body -->

      <button type="button" id="btn-close-stats" class="close-btn" aria-label="Close Dashboard" @click="session.closeOverlay()">OK</button>
    </div>
  </div>
</template>
