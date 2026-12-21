<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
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
import { closeDialog, openDialog } from '../../portal'
import { parseEmoji } from '../../theme/twemoji'
import MorphText from '../common/MorphText.vue'
import OutcomeGlyph from './OutcomeGlyph.vue'

const props = defineProps<{ open: boolean }>()

const session = useSession()
const dashboard = useDashboard()
const { t, locale } = useI18n()

const translate: Translator = (key, named) => t(key, named as Record<string, unknown>)

const tab = ref<ChartKind>('gabor')
const newName = ref('')
const importInput = ref<HTMLInputElement | null>(null)

/** Visible text confirmation of the CSV export, announced through the button's status span. */
const EXPORT_CONFIRM_MS = 2500
const exportSaved = ref(false)
let exportTimer = 0

function clearExportTimer(): void {
  if (exportTimer !== 0) window.clearTimeout(exportTimer)
  exportTimer = 0
}

/** Containers are filled imperatively: the reference renders innerHTML too. */
const root = ref<HTMLElement | null>(null)
const gaborChart = ref<HTMLElement | null>(null)
const synopChart = ref<HTMLElement | null>(null)
const rdsChart = ref<HTMLElement | null>(null)
const gaborList = ref<HTMLElement | null>(null)
const synopList = ref<HTMLElement | null>(null)
const rdsList = ref<HTMLElement | null>(null)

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

/**
 * An empty history keeps the card: the panel marks where the sessions will live, and
 * without it the message floats over empty space. The line inside is set like the
 * chart legend above (11 px, grey, light), so the card reads as a quiet empty state
 * instead of a bright sentence in an empty frame. The first session fills the list.
 *
 * The swap happens only on the open, active tab: a hidden panel keeps the reference
 * markup (and the 16-state style gate measures hidden panels too), while the reader
 * never sees anything but the active one.
 */

/** The visible, empty tab shows the muted line instead of the list. */
const gaborEmpty = computed(() => props.open && tab.value === 'gabor' && gaborSessions.value.length === 0);
const synopEmpty = computed(() => props.open && tab.value === 'synop' && synopSessions.value.length === 0);
const rdsEmpty = computed(() => props.open && tab.value === 'rds' && rdsSessions.value.length === 0);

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

/** Focus cycle, mask and Tab trap of `main:src/ui/modal.ts` live in the portal. */

/**
 * The dashboard is in the portal from boot, like `main:index.html`; the repository
 * is read and the charts are drawn only when it opens, so the closed sheet stays
 * empty exactly like the reference.
 */
watch(
  () => props.open,
  async (open) => {
    if (!open) {
      clearExportTimer()
      exportSaved.value = false
      closeDialog(root.value)
      return
    }

    dashboard.init(t('defaultPatientName'))
    await nextTick()
    renderAll()
    parseEmoji(root.value)
    openDialog(root.value)
  },
  { flush: 'post' }
)

/** Profile CRUD, import and purge all refresh `sessions`, which redraws both blocks. */
watch(
  [gaborSessions, synopSessions, rdsSessions, locale],
  () => {
    if (props.open) renderAll()
  },
  { flush: 'post' }
)

/**
 * Two-way bridge: the select must follow the active profile after a deletion.
 *
 * `main:DashboardController.refreshStatsUI` reset the running block on every action
 * that swaps the patient or rewrites the history: the volatile counters, the live
 * machine and the block id all start over, so the next answer can never be written
 * under the patient who was on screen before the swap.
 */
const activeProfile = computed({
  get: () => dashboard.activeProfileId.value ?? '',
  set: (id: string) => {
    dashboard.selectProfile(id)
    session.resetSessionProgress()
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
  session.resetSessionProgress()
  session.uiSound('click')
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
  if (dashboard.deleteProfile() === 'ok') session.resetSessionProgress()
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
  session.resetSessionProgress()
}

/** `main` used the compact preset label in the Mode column. */
function modeLabel(protocol: string): string {
  const key = `lblCompactPreset${protocol.charAt(0).toUpperCase()}${protocol.slice(1)}`
  return t(key) || protocol
}

/**
 * Reverse of {@link modeLabel}: the CSV import reads the same labels the export
 * writes, so a report keeps its clinical preset through a round trip. The app layer
 * owns this because the vocabulary is i18n; the core never hardcodes a translation.
 */
const MODE_PROTOCOLS = [
  'occlusion',
  'binocular',
  'peripheral',
  'blitz',
  'flicker',
  'custom',
  'rds',
  'synoptophore',
] as const

/**
 * Labels written by earlier builds must keep importing after a cosmetic change (the
 * RDS icon moved from 🧊 to 🌫️). The icon is decoration, not vocabulary, so it is
 * stripped before the comparison instead of pinning a second label table.
 */
const withoutIcon = (label: string): string => label.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '').trim()

function protocolForLabel(label: string): string | null {
  const wanted = withoutIcon(label)
  for (const protocol of MODE_PROTOCOLS) {
    if (withoutIcon(modeLabel(protocol)) === wanted) return protocol
  }
  return null
}

const importVocabulary = { modeLabel, protocolForLabel }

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
  session.uiSound('saved')

  clearExportTimer()
  exportSaved.value = true
  exportTimer = window.setTimeout(() => {
    exportTimer = 0
    exportSaved.value = false
    // Restore the Twemoji image of the original label after the text swap.
    void nextTick(() => parseEmoji(root.value))
  }, EXPORT_CONFIRM_MS)
}

onBeforeUnmount(clearExportTimer)

function pickFile(): void {
  session.uiSound('click')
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
  const preview = dashboard.previewCsv(text, importVocabulary)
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
  session.resetSessionProgress()
  session.showAlert(t('titleImportConfirm'), t('msgImportSuccess', { count: imported }))
}
</script>

<template>
  <div
    id="stats-modal"
    ref="root"
    class="modal"
    :class="{ 'modal-open': open }"
    role="dialog"
    aria-modal="true"
    aria-labelledby="statsTitle"
    tabindex="-1"
    @click.self="session.closeOverlay()"
  >
    <div class="modal-content">
      <h2 id="statsTitle" data-i18n="statsTitle">{{ t('statsTitle') }}</h2>
      <div class="modal-scroll-body" tabindex="0">

        <!-- Profile Selector Row -->
        <div class="settings-row u-mt-xs">
          <label data-i18n="lblActiveProfile">{{ t('lblActiveProfile') }}</label>
          <select
            id="select-active-profile"
            class="profile-select"
            :aria-label="t('lblActiveProfile')"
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
              :aria-label="t('placeholderNewProfile')"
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
          <button type="button" id="btn-export-csv" class="dash-btn btn-ghost-green icon-btn" @click="exportCsv">
            <span class="icon-btn__icon" aria-hidden="true">
              <span class="morph-icon" :class="{ 'is-saved': exportSaved }">
                <span class="morph-icon__layer morph-icon__layer--from">📊</span>
                <span class="morph-icon__layer morph-icon__layer--to"><OutcomeGlyph kind="check" /></span>
              </span>
            </span>
            <MorphText
              :text="exportSaved ? t('exportSaved') : t('btnExportCSV')"
              class="icon-btn__label"
              :label-class="exportSaved ? 'export-status' : undefined"
              :label-role="exportSaved ? 'status' : undefined"
              :label-aria-live="exportSaved ? 'polite' : undefined"
            />
          </button>
          <button type="button" id="btn-import-csv" class="dash-btn btn-ghost-blue icon-btn" @click="pickFile">
            <span class="icon-btn__icon" aria-hidden="true">📥</span>
            <span class="icon-btn__label">{{ t('btnImportCSV') }}</span>
          </button>
          <input ref="importInput" type="file" id="input-import-csv" accept=".csv" aria-label="Import CSV" style="display: none;" @change="onFile">
          <button type="button" id="btn-clear-history" class="dash-btn btn-ghost-red icon-btn" @click="clearHistory">
            <span class="icon-btn__icon" aria-hidden="true">🧹</span>
            <span class="icon-btn__label">{{ t('btnClearHistory') }}</span>
          </button>
        </div>

        <!-- Symmetrical Divider separating Global Profile Actions from Analytics -->
        <hr class="dashed-divider" aria-hidden="true">

        <!-- Symmetrical Tab Segmented Pill Control (3-Tab config) -->
        <nav id="stats-tab-bar" class="modal-tab-bar" role="tablist" aria-label="Statistics Categories">
          <button type="button" id="tab-gabor" class="tab-btn" role="tab" :aria-selected="String(tab === 'gabor')" aria-controls="tab-gabor-content" :class="{ active: tab === 'gabor' }" @click="tab = 'gabor'">
            <span class="tab-btn-icon">🧿</span>
            <span class="tab-btn-text" data-i18n="tabGabor">{{ t('tabGabor') }}</span>
          </button>
          <button type="button" id="tab-synop" class="tab-btn" role="tab" :aria-selected="String(tab === 'synop')" aria-controls="tab-tab-synop-content" :class="{ active: tab === 'synop' }" @click="tab = 'synop'">
            <span class="tab-btn-icon">🧲</span>
            <span class="tab-btn-text" data-i18n="tabSynop">{{ t('tabSynop') }}</span>
          </button>
          <button type="button" id="tab-rds" class="tab-btn" role="tab" :aria-selected="String(tab === 'rds')" aria-controls="tab-rds-content" :class="{ active: tab === 'rds' }" @click="tab = 'rds'">
            <span class="tab-btn-icon">🌫️</span>
            <span class="tab-btn-text" data-i18n="tabRDS">{{ t('tabRDS') }}</span>
          </button>
        </nav>

        <!-- Gabor Sensory Training Viewport -->
        <div id="tab-gabor-content" role="tabpanel" aria-labelledby="tab-gabor" :style="{ display: tab === 'gabor' ? 'block' : 'none' }">
          <!-- Procedural SVG Progress Chart -->
          <div ref="gaborChart" id="progress-chart-container" class="chart-card" aria-hidden="true"></div>

          <!-- Progress Chart Descriptive Legend Info -->
          <div class="chart-legend-wrapper">
            <span data-i18n-html="chartLegend" style="font-size: 11px; color: var(--color-ink-muted); font-weight: 300; letter-spacing: 0.2px;" v-html="t('chartLegend')"></span>
          </div>

          <!-- Chronological Sessions List -->
          <div class="leaderboard-container" tabindex="0">
            <ul v-show="!gaborEmpty" ref="gaborList" id="leaderboard-list" class="leaderboard-list" aria-label="Gabor Sessions List"></ul>
            <div v-if="gaborEmpty" class="chart-legend-wrapper" style="margin-bottom: 0;">
              <span style="font-size: 11px; color: var(--color-ink-muted); font-weight: 300; letter-spacing: 0.2px;">{{ t('noHistory') }}</span>
            </div>
          </div>
        </div>

        <!-- Synoptophore Motor Vergence Viewport -->
        <div id="tab-tab-synop-content" role="tabpanel" aria-labelledby="tab-synop" :style="{ display: tab === 'synop' ? 'block' : 'none' }">
          <!-- Procedural SVG Synop Deviation Chart -->
          <div ref="synopChart" id="synop-chart-container" class="chart-card" aria-hidden="true"></div>

          <!-- Progress Chart Descriptive Legend Info for Synoptophore -->
          <div class="chart-legend-wrapper">
            <span data-i18n-html="synopChartLegend" style="font-size: 11px; color: var(--color-ink-muted); font-weight: 300; letter-spacing: 0.2px;" v-html="t('synopChartLegend')"></span>
          </div>

          <!-- Chronological Synoptophore Sessions List -->
          <div class="leaderboard-container" tabindex="0">
            <ul v-show="!synopEmpty" ref="synopList" id="leaderboard-list-synop" class="leaderboard-list" aria-label="Synoptophore Sessions List"></ul>
            <div v-if="synopEmpty" class="chart-legend-wrapper" style="margin-bottom: 0;">
              <span style="font-size: 11px; color: var(--color-ink-muted); font-weight: 300; letter-spacing: 0.2px;">{{ t('noHistory') }}</span>
            </div>
          </div>
        </div>

        <!-- Stereopsis Training Viewport -->
        <div id="tab-rds-content" role="tabpanel" aria-labelledby="tab-rds" :style="{ display: tab === 'rds' ? 'block' : 'none' }">
          <!-- Procedural SVG Stereopsis Progress Chart -->
          <div ref="rdsChart" id="rds-chart-container" class="chart-card" aria-hidden="true"></div>

          <!-- Progress Chart Descriptive Legend Info for RDS -->
          <div class="chart-legend-wrapper">
            <span data-i18n-html="rdsChartLegend" style="font-size: 11px; color: var(--color-ink-muted); font-weight: 300; letter-spacing: 0.2px;" v-html="t('rdsChartLegend')"></span>
          </div>

          <!-- Chronological RDS Sessions List -->
          <div class="leaderboard-container" tabindex="0">
            <ul v-show="!rdsEmpty" ref="rdsList" id="leaderboard-list-rds" class="leaderboard-list" aria-label="Stereogram Sessions List"></ul>
            <div v-if="rdsEmpty" class="chart-legend-wrapper" style="margin-bottom: 0;">
              <span style="font-size: 11px; color: var(--color-ink-muted); font-weight: 300; letter-spacing: 0.2px;">{{ t('noHistory') }}</span>
            </div>
          </div>
        </div>

      </div> <!-- End modal-scroll-body -->

      <button type="button" id="btn-close-stats" class="close-btn" @click="session.closeOverlay()">OK</button>
    </div>
  </div>
</template>
