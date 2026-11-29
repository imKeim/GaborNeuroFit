<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { visibleInMode } from '../../settings/pills'

defineProps<{
  id: number
  headerKey: string
  open: boolean
  visibleIn: 'gabor' | 'synoptophore' | 'rds'
}>()

const emit = defineEmits<{ (e: 'toggle'): void }>()

const { mode } = useSession()
const { t } = useI18n()

/**
 * W3C a11y bridge of the reference build: Enter and Space activate the header.
 * A header dimmed by the reference (`pointer-events: none`) is a disabled control,
 * so it swallows the keyboard too — the click can never reach it.
 */
function onKey(event: KeyboardEvent): void {
  if (event.key !== 'Enter' && event.key !== ' ') return
  const header = event.currentTarget as HTMLElement | null
  if (header?.style.pointerEvents === 'none') return
  event.preventDefault()
  emit('toggle')
}
</script>

<template>
                    <div class="accordion-header" :id="'accordion-header-' + id" tabindex="0" :data-visible-in="visibleIn" v-show="visibleInMode(mode, visibleIn)" role="button" :aria-expanded="String(open)" :aria-controls="'accordion-content-' + id" @click="emit('toggle')" @keydown="onKey">
                        <span :data-i18n="headerKey">{{ t(headerKey) }}</span>
                        <span class="accordion-arrow" :class="{ active: open }" :id="'accordion-arrow-' + id" aria-hidden="true">›</span>
                    </div>
                    <div class="accordion-content" :class="{ open }" :id="'accordion-content-' + id" :data-visible-in="visibleIn" v-show="visibleInMode(mode, visibleIn)" role="region" :aria-labelledby="'accordion-header-' + id">
                        <slot />
                    </div>
</template>
