import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import AppShell from './ui/components/shell/AppShell.vue'
import en from './i18n/en.json'
import ru from './i18n/ru.json'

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
  return localStorage.getItem('gabor_lang') || 'en'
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
app.mount('#vue-root')

