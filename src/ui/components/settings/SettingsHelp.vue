<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { splitHelpRows } from '../../theme/emoji-text'

/**
 * One setting's help text (`help*` dictionary entries). The legacy string packs
 * three `<br>`-separated sentences with a leading emoji into one block; each
 * sentence is rendered as an icon rail plus a hanging text column. No decorative
 * container around the emoji: the icon stays a bare Twemoji.
 */
const props = defineProps<{ helpKey: string }>()

const { t } = useI18n()
const rows = computed(() => splitHelpRows(t(props.helpKey)))
</script>

<template>
  <span class="settings-help" :data-i18n-html="helpKey">
    <span v-for="(row, index) in rows" :key="index" class="settings-help__row">
      <span class="settings-help__icon" aria-hidden="true">{{ row.emoji }}</span>
      <span class="settings-help__text" v-html="row.html"></span>
    </span>
  </span>
</template>
