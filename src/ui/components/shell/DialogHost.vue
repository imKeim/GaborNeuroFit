<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { closeDialog, openDialog } from '../../portal'
import { splitLeadingEmoji } from '../../theme/emoji-text'
import { parseEmoji } from '../../theme/twemoji'

/**
 * Portal layer of `main:index.html` → `#custom-alert-modal` and
 * `#custom-confirm-modal` (lines 801–825). Both nodes live in the DOM at all times
 * and only swap the `modal-open` class, exactly like the reference, so the entrance
 * transition and the z-index ladder of the legacy CSS keep working.
 *
 * The Tab trap, the inert background and focus restoration belong to the
 * shared portal (`../../portal`), which is also the single owner of
 * `body.modal-is-open`.
 */
const session = useSession()
const { dialog } = session
const { t } = useI18n()

const alertRoot = ref<HTMLElement | null>(null)
const confirmRoot = ref<HTMLElement | null>(null)

/**
 * `main` rewrites the one node of each kind and never clears it on close: the last
 * text and its parsed emoji stay in the closed node. Keeping them here reproduces
 * that, so a closed dialog looks the same in a DOM snapshot as in the reference.
 *
 * The title and the body are text, never markup: the body interpolates a profile
 * name typed by the clinician, and `main`'s `innerHTML` would have rendered it as
 * HTML (`Ann <b>Bold</b>` became bold, `<img onerror>` ran). Only the handbook and
 * the `help*` dictionary entries are trusted HTML.
 */
const lastAlert = ref<{ title: string; text: string; color: string } | null>(null)
const lastConfirm = ref<{ title: string; text: string; yes: string; no: string; color: string } | null>(null)

/**
 * `main:src/ui/modal.ts → resolveHeaderColor`: the severity of the title decides the
 * header colour, so an import report is blue, a clinical break is gold and an
 * irreversible action is red.
 */
function resolveHeaderColor(title: string): string {
  const lower = title.toLowerCase()
  if (title.includes('❌') || lower.includes('danger') || lower.includes('опасно')) return 'var(--color-danger-text)'
  if (title.includes('🥇') || title.includes('🎯') || title.includes('🏆')) return 'var(--color-success)'
  if (title.includes('⚠️') || lower.includes('warning') || lower.includes('предупреждение')) return 'var(--color-warning)'
  return 'var(--color-accent-text)'
}

const alertTitle = (): string =>
  dialog.value?.kind === 'alert' ? dialog.value.title : lastAlert.value?.title ?? ''
const alertText = (): string =>
  dialog.value?.kind === 'alert' ? dialog.value.text : lastAlert.value?.text ?? ''
const confirmTitle = (): string =>
  dialog.value?.kind === 'confirm' ? dialog.value.title : lastConfirm.value?.title ?? ''
const confirmText = (): string =>
  dialog.value?.kind === 'confirm' ? dialog.value.text : lastConfirm.value?.text ?? ''
const alertTitleParts = computed(() => splitLeadingEmoji(alertTitle()))
const confirmTitleParts = computed(() => splitLeadingEmoji(confirmTitle()))

/**
 * The colour is part of the retained dialog state: after `resolveDialog` clears
 * `dialog`, the node stays in the DOM for the 300 ms fade-out, and deriving the
 * colour from `null` used to flip it to the warning fallback (yellow) mid-fade.
 * The static fallbacks only apply before the first dialog of a kind was ever shown,
 * matching the reference markup.
 */
const alertColor = (): string => {
  if (dialog.value?.kind === 'alert') return resolveHeaderColor(dialog.value.title)
  return lastAlert.value?.color ?? 'var(--color-warning)'
}
const confirmColor = (): string => {
  if (dialog.value?.kind === 'confirm') return resolveHeaderColor(dialog.value.title)
  return lastConfirm.value?.color ?? 'var(--color-danger-text)'
}

const confirmYes = (): string =>
  dialog.value?.kind === 'confirm' && dialog.value.yes
    ? dialog.value.yes
    : lastConfirm.value?.yes || t('confirmYes')
const confirmNo = (): string =>
  dialog.value?.kind === 'confirm' && dialog.value.no
    ? dialog.value.no
    : lastConfirm.value?.no || t('confirmNo')

function rootFor(kind: 'alert' | 'confirm'): HTMLElement | null {
  return kind === 'alert' ? alertRoot.value : confirmRoot.value
}

/**
 * `main:showCustomAlert` / `main:showCustomConfirm` rewrite the one node of their
 * kind and open it. A dialog replaced by the other kind closes its node first, so
 * the stack never keeps a shadow dialog behind the visible one.
 */
watch(
  dialog,
  (next, previous) => {
    if (previous) closeDialog(rootFor(previous.kind))
    if (!next) return
    if (next.kind === 'alert') lastAlert.value = { title: next.title, text: next.text, color: resolveHeaderColor(next.title) }
    else
      lastConfirm.value = {
        title: next.title,
        text: next.text,
        yes: next.yes ?? '',
        no: next.no ?? '',
        color: resolveHeaderColor(next.title),
      }
    const root = rootFor(next.kind)
    parseEmoji(root)
    openDialog(root)
  },
  { flush: 'post' }
)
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
      <h2 id="custom-alert-title" class="modal-title--compact" :style="{ color: alertColor() }">
        <span v-if="alertTitleParts.emoji" :key="alertTitleParts.emoji" class="modal-title__icon" aria-hidden="true">{{ alertTitleParts.emoji }}</span>
        <span class="modal-title__text">{{ alertTitleParts.text }}</span>
      </h2>
      <div class="modal-scroll-body modal-scroll-body--compact">
        <p id="custom-alert-text" style="margin: 0;">{{ alertText() }}</p>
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
      <h2 id="custom-confirm-title" class="modal-title--compact" :style="{ color: confirmColor() }">
        <span v-if="confirmTitleParts.emoji" :key="confirmTitleParts.emoji" class="modal-title__icon" aria-hidden="true">{{ confirmTitleParts.emoji }}</span>
        <span class="modal-title__text">{{ confirmTitleParts.text }}</span>
      </h2>
      <div class="modal-scroll-body modal-scroll-body--compact">
        <p id="custom-confirm-text" style="margin: 0;">{{ confirmText() }}</p>
      </div>
      <div class="confirm-btn-group">
        <button type="button" id="btn-confirm-yes" class="close-btn confirm-btn-yes" data-i18n="confirmYes" @click="session.resolveDialog(true)">{{ confirmYes() }}</button>
        <button type="button" id="btn-confirm-no" class="close-btn confirm-btn-no" data-i18n="confirmNo" @click="session.resolveDialog(false)">{{ confirmNo() }}</button>
      </div>
    </div>
  </div>
</template>
