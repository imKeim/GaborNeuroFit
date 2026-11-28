<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { t } = useI18n()

const sections = [
  { title: 'infoAboutTitle', body: 'infoAboutText' },
  { title: 'infoGaborTitle', body: 'infoGaborText' },
  { title: 'infoSynopTitle', body: 'infoSynopText' },
  { title: 'infoRdsTitle', body: 'infoRdsText' },
  { title: 'infoSafetyTitle', body: 'infoSafetyText' },
]
</script>

<template>
  <section id="shell-info-modal" class="info" role="dialog" aria-modal="true" :aria-label="t('modalTitle')">
    <header class="info__header">
      <h2 class="info__title">{{ t('modalTitle') }}</h2>
      <button id="shell-info-close" type="button" class="info__close" :aria-label="t('btnClose')" @click="session.closeOverlay()">✕</button>
    </header>

    <div class="info__body">
      <article v-for="section in sections" :key="section.title" class="info__section">
        <h3 class="info__heading">{{ t(section.title) }}</h3>
        <div class="info__text" v-html="t(section.body)" />
      </article>
    </div>

    <footer class="info__footer">
      <button id="shell-info-ok" type="button" class="info__ok" @click="session.closeOverlay()">OK</button>
    </footer>
  </section>
</template>
