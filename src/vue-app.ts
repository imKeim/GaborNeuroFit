import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import AppShell from './ui/components/shell/AppShell.vue'
import { resolveLanguage } from './core/settings/settings-repository'
import en from './i18n/en.json'
import ru from './i18n/ru.json'

/**
 * First launch follows the browser language like `main@a77e82e`; the same
 * resolver feeds the settings repository, so the very first paint is already in
 * the right language instead of translating on load.
 */
const readLocale = (): string => {
  try {
    const stored = localStorage.getItem('gnf.settings.v2')
    if (stored) {
      const lang = (JSON.parse(stored) as { system?: { lang?: string } })?.system?.lang
      if (lang === 'en' || lang === 'ru') return lang
    }
  } catch {
    /* corrupted settings fall back to the legacy key */
  }
  return localStorage.getItem('gabor_lang') || resolveLanguage(navigator.language)
}

const i18n = createI18n({
  legacy: false,
  warnHtmlMessage: false,
  locale: readLocale(),
  fallbackLocale: 'en',
  messages: { en, ru }
})

const app = createApp(AppShell)
app.use(createPinia())
app.use(i18n)
app.mount('#app-wrapper')

// Vue marks its mount container with `data-v-app` after mounting. The legacy skin
// is compared attribute by attribute against `main@a77e82e`, which never had the
// marker, so it is dropped once the shell is live.
document.getElementById('app-wrapper')?.removeAttribute('data-v-app')

