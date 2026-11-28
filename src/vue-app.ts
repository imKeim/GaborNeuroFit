import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import App from './components/App.vue'
import AppShell from './ui/components/shell/AppShell.vue'
import en from './i18n/en.json'
import ru from './i18n/ru.json'

const useReactiveShell = new URLSearchParams(globalThis.location.search).has('shell')

const i18n = createI18n({
  legacy: false,
  warnHtmlMessage: false,
  locale: localStorage.getItem('gabor_lang') || 'en',
  fallbackLocale: 'en',
  messages: { en, ru }
})

const app = createApp(useReactiveShell ? AppShell : App)
app.use(createPinia())
app.use(i18n)
app.mount('#vue-root')

