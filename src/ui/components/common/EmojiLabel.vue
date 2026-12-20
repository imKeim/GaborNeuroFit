<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { splitLeadingEmoji } from '../../theme/emoji-text'

/**
 * A heading/label whose leading emoji is split into its own rail. The text wraps
 * under itself instead of sliding beneath the glyph. The emoji stays bare; the
 * parent context (accordion header, handbook heading) owns the rail widths.
 */
const props = defineProps<{ i18nKey: string }>()

const { t } = useI18n()
const parts = computed(() => splitLeadingEmoji(t(props.i18nKey)))
</script>

<template>
  <span class="emoji-label">
    <span class="emoji-label__icon" aria-hidden="true">{{ parts.emoji }}</span>
    <span class="emoji-label__text">{{ parts.text }}</span>
  </span>
</template>
