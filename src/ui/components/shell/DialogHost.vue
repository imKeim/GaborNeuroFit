<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { parseEmoji } from '../../theme/twemoji'

/**
 * Portal layer of `main:index.html` → `#custom-alert-modal` and
 * `#custom-confirm-modal` (lines 801–825). Both nodes live in the DOM at all times
 * and only swap the `modal-open` class, exactly like the reference, so the entrance
 * transition and the z-index ladder of the legacy CSS keep working.
 *
 * The Tab trap and `aria-hidden` belong to the shared portal of Task 9.
 */
const session = useSession()
const { dialog } = session
const { t } = useI18n()

const alertRoot = ref<HTMLElement | null>(null)
const confirmRoot = ref<HTMLElement | null>(null)

/** Focus cycle of `main:src/ui/modal.ts → openModal`. */
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

let previousActiveElement: HTMLElement | null = null
let focusTimer = 0

/**
 * `main:src/ui/modal.ts → resolveHeaderColor`: the severity of the title decides the
 * header colour, so an import report is blue, a clinical break is gold and an
 * irreversible action is red.
 */
function resolveHeaderColor(title: string): string {
  const lower = title.toLowerCase()
  if (title.includes('❌') || lower.includes('danger') || lower.includes('опасно')) return '#ef4444'
  if (title.includes('🥇') || title.includes('🎯') || title.includes('🏆')) return '#22c55e'
  if (title.includes('⚠️') || lower.includes('warning') || title.includes('предупреждение')) return '#eab308'
  return '#3b90ff'
}

const alertTitle = (): string => (dialog.value?.kind === 'alert' ? dialog.value.title : '')
const alertText = (): string => (dialog.value?.kind === 'alert' ? dialog.value.text : '')
const confirmTitle = (): string => (dialog.value?.kind === 'confirm' ? dialog.value.title : '')
const confirmText = (): string => (dialog.value?.kind === 'confirm' ? dialog.value.text : '')

/** The reference keeps the static markup colour while the dialog is empty. */
const alertColor = (): string => (dialog.value?.kind === 'alert' ? resolveHeaderColor(dialog.value.title) : '#eab308')
const confirmColor = (): string =>
  dialog.value?.kind === 'confirm' ? resolveHeaderColor(dialog.value.title) : '#ef4444'

const confirmYes = (): string =>
  dialog.value?.kind === 'confirm' && dialog.value.yes ? dialog.value.yes : t('confirmYes')
const confirmNo = (): string =>
  dialog.value?.kind === 'confirm' && dialog.value.no ? dialog.value.no : t('confirmNo')

/** `main:openModal`: focus the dialog, then its first visible control 50 ms later. */
async function open(root: HTMLElement | null): Promise<void> {
  if (!root) return
  previousActiveElement = document.activeElement instanceof HTMLElement ? document.activeElement : null
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()

  document.body.classList.add('modal-is-open')

  await nextTick()
  parseEmoji(root)
  root.focus()

  window.clearTimeout(focusTimer)
  focusTimer = window.setTimeout(() => {
    const focusable = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (element) => element.offsetWidth > 0 && element.offsetHeight > 0,
    )
    focusable[0]?.focus()
  }, 50)
}

/** `main:closeModal`: restore focus and keep the status bar from animating. */
function close(): void {
  window.clearTimeout(focusTimer)
  focusTimer = 0

  // The dashboard underneath keeps its own blur: the shell watches the overlay, so
  // the body class is only dropped when nothing else is open.
  if (session.overlay.value === null) document.body.classList.remove('modal-is-open')

  if (!previousActiveElement) return
  const statusBar = document.getElementById('mode-status-bar')
  statusBar?.classList.add('no-transition')
  previousActiveElement.focus()
  previousActiveElement = null
  if (statusBar) {
    requestAnimationFrame(() => {
      statusBar.classList.remove('no-transition')
    })
  }
}

watch(dialog, (next, previous) => {
  if (next && !previous) void open(next.kind === 'alert' ? alertRoot.value : confirmRoot.value)
  else if (!next && previous) close()
})
</script>

<template>
  <!-- View: Alert Dialog -->
  <div
    id="custom-alert-modal"
    ref="alertRoot"
    class="modal modal--alert"
    :class="{ 'modal-open': dialog?.kind === 'alert' }"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="custom-alert-title"
    aria-describedby="custom-alert-text"
    tabindex="-1"
  >
    <div class="modal-content modal-content--compact">
      <h2 id="custom-alert-title" class="modal-title--compact" :style="{ color: alertColor() }" v-html="alertTitle()"></h2>
      <div class="modal-scroll-body modal-scroll-body--compact">
        <p id="custom-alert-text" style="margin: 0;" v-html="alertText()"></p>
      </div>
      <button type="button" id="btn-close-custom-alert" class="close-btn close-btn--compact" @click="session.resolveDialog(true)">OK</button>
    </div>
  </div>

  <!-- View: Confirmation Dialog -->
  <div
    id="custom-confirm-modal"
    ref="confirmRoot"
    class="modal modal--confirm"
    :class="{ 'modal-open': dialog?.kind === 'confirm' }"
    role="dialog"
    aria-modal="true"
    aria-labelledby="custom-confirm-title"
    aria-describedby="custom-confirm-text"
    tabindex="-1"
  >
    <div class="modal-content modal-content--compact">
      <h2 id="custom-confirm-title" class="modal-title--compact" :style="{ color: confirmColor() }" v-html="confirmTitle()"></h2>
      <div class="modal-scroll-body modal-scroll-body--compact">
        <p id="custom-confirm-text" style="margin: 0;" v-html="confirmText()"></p>
      </div>
      <div class="confirm-btn-group">
        <button type="button" id="btn-confirm-yes" class="close-btn confirm-btn-yes" data-i18n="confirmYes" @click="session.resolveDialog(true)">{{ confirmYes() }}</button>
        <button type="button" id="btn-confirm-no" class="close-btn confirm-btn-no" data-i18n="confirmNo" @click="session.resolveDialog(false)">{{ confirmNo() }}</button>
      </div>
    </div>
  </div>
</template>
