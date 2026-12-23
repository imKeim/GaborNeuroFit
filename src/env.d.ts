/// <reference types="vite/client" />

/** Application version injected from `package.json` by Vite. */
declare const __APP_VERSION__: string

/** Safari still exposes the prefixed constructor; the audio engine falls back to it. */
interface Window {
  webkitAudioContext?: typeof AudioContext
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}