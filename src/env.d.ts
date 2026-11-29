/// <reference types="vite/client" />

/** Safari still exposes the prefixed constructor; the audio engine falls back to it. */
interface Window {
  webkitAudioContext?: typeof AudioContext
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}