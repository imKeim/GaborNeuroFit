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

<style scoped>
.info {
  display: flex;
  flex-direction: column;
  width: min(560px, 94vw);
  max-height: 88vh;
  border-radius: 18px;
  background: #1a2230;
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
  overflow: hidden;
}

.info__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
}

.info__title {
  margin: 0;
  font-size: 17px;
  color: #3b90ff;
}

.info__close {
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 50%;
  background: #263042;
  color: #f1f3f9;
  cursor: pointer;
}

.info__body {
  padding: 4px 18px 16px;
  overflow-y: auto;
  font-size: 12px;
  line-height: 1.55;
  color: #cbd5e1;
}

.info__heading {
  margin: 14px 0 6px;
  font-size: 13px;
  color: #3b90ff;
}

.info__text :deep(ul) {
  margin: 0;
  padding-left: 18px;
}

.info__text :deep(li) {
  margin-bottom: 6px;
}

.info__text :deep(strong) {
  color: #f1f3f9;
}

.info__footer {
  padding: 12px 18px 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.info__ok {
  width: 100%;
  padding: 11px;
  border: none;
  border-radius: 10px;
  background: #2a3446;
  color: #ffffff;
  font-weight: 700;
  cursor: pointer;
}
</style>

