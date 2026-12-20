<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { closeDialog, openDialog } from '../../portal'
import { parseEmoji } from '../../theme/twemoji'
import EmojiLabel from '../common/EmojiLabel.vue'

/**
 * Clinical handbook, `main:index.html` lines 826–849. The four lists are dictionary
 * HTML (`data-i18n-html` in the reference), so their text is injected verbatim.
 *
 * The sheet stays in the portal and only swaps `modal-open`, exactly like the
 * reference; the mask, the Tab trap and the focus cycle live in the shared portal.
 */
const props = defineProps<{ open: boolean }>()

const session = useSession()
const { t } = useI18n()

const root = ref<HTMLElement | null>(null)

watch(
  () => props.open,
  (open) => {
    if (!open) {
      closeDialog(root.value)
      return
    }
    parseEmoji(root.value)
    openDialog(root.value)
  },
  { flush: 'post' }
)
</script>

<template>
  <div
    id="info-modal"
    ref="root"
    class="modal"
    :class="{ 'modal-open': open }"
    role="dialog"
    aria-modal="true"
    aria-labelledby="modalTitle"
    tabindex="-1"
    @click.self="session.closeOverlay()"
  >
    <div class="modal-content">
      <h2 id="modalTitle" data-i18n="modalTitle">{{ t('modalTitle') }}</h2>
      <div class="modal-scroll-body" tabindex="0">
        <h4 data-i18n="infoAboutTitle"><EmojiLabel i18n-key="infoAboutTitle" /></h4>
        <p data-i18n-html="infoAboutText" v-html="t('infoAboutText')"></p>

        <h4 data-i18n="infoGaborTitle"><EmojiLabel i18n-key="infoGaborTitle" /></h4>
        <ul id="info-gabor-list" data-i18n-html="infoGaborText" v-html="t('infoGaborText')"></ul>

        <h4 data-i18n="infoSynopTitle"><EmojiLabel i18n-key="infoSynopTitle" /></h4>
        <ul id="info-synop-list" data-i18n-html="infoSynopText" v-html="t('infoSynopText')"></ul>

        <h4 data-i18n="infoRdsTitle"><EmojiLabel i18n-key="infoRdsTitle" /></h4>
        <ul id="info-rds-list" data-i18n-html="infoRdsText" v-html="t('infoRdsText')"></ul>

        <h4 data-i18n="infoSafetyTitle"><EmojiLabel i18n-key="infoSafetyTitle" /></h4>
        <ul id="info-safety-list" data-i18n-html="infoSafetyText" v-html="t('infoSafetyText')"></ul>
      </div>
      <button type="button" id="btn-close-modal" class="close-btn" @click="session.closeOverlay()">OK</button>
    </div>
  </div>
</template>
