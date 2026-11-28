<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { parseEmoji } from '../../theme/twemoji'

/**
 * Clinical handbook, `main:index.html` lines 826–849. The four lists are dictionary
 * HTML (`data-i18n-html` in the reference), so their text is injected verbatim.
 *
 * The sheet is mounted while open, but the `modal-open` class is applied one layout
 * pass later: the closed style has to be computed first or the entrance transition
 * snaps away (Task 3 precedent).
 */
const session = useSession()
const { t } = useI18n()

const isOpen = ref(false)
const root = ref<HTMLElement | null>(null)

/** Focus cycle of `main:src/ui/modal.ts → openModal`. */
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

onMounted(async () => {
  void root.value?.offsetWidth
  isOpen.value = true
  await nextTick()
  if (!root.value) return

  parseEmoji(root.value)

  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  root.value.focus()
  window.setTimeout(() => {
    const focusable = Array.from(root.value?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
      (element) => element.offsetWidth > 0 && element.offsetHeight > 0,
    )
    focusable[0]?.focus()
  }, 50)
})
</script>

<template>
  <div
    id="info-modal"
    ref="root"
    class="modal"
    :class="{ 'modal-open': isOpen }"
    role="dialog"
    aria-modal="true"
    aria-labelledby="modalTitle"
    tabindex="-1"
  >
    <div class="modal-content">
      <h2 id="modalTitle" data-i18n="modalTitle">{{ t('modalTitle') }}</h2>
      <div class="modal-scroll-body" tabindex="0">
        <h4 data-i18n="infoAboutTitle">{{ t('infoAboutTitle') }}</h4>
        <p data-i18n-html="infoAboutText" v-html="t('infoAboutText')"></p>

        <h4 data-i18n="infoGaborTitle">{{ t('infoGaborTitle') }}</h4>
        <ul id="info-gabor-list" data-i18n-html="infoGaborText" v-html="t('infoGaborText')"></ul>

        <h4 data-i18n="infoSynopTitle">{{ t('infoSynopTitle') }}</h4>
        <ul id="info-synop-list" data-i18n-html="infoSynopText" v-html="t('infoSynopText')"></ul>

        <h4 data-i18n="infoRdsTitle">{{ t('infoRdsTitle') }}</h4>
        <ul id="info-rds-list" data-i18n-html="infoRdsText" v-html="t('infoRdsText')"></ul>

        <h4 data-i18n="infoSafetyTitle">{{ t('infoSafetyTitle') }}</h4>
        <ul id="info-safety-list" data-i18n-html="infoSafetyText" v-html="t('infoSafetyText')"></ul>
      </div>
      <button type="button" id="btn-close-modal" class="close-btn" @click="session.closeOverlay()">OK</button>
    </div>
  </div>
</template>
