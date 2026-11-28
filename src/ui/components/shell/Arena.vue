<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import Curtain from './Curtain.vue'
import FixationCross from './FixationCross.vue'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { snapshot, settings } = session

const gaborCanvas = ref<HTMLCanvasElement | null>(null)
const overlayCanvas = ref<HTMLCanvasElement | null>(null)

const crossSize = computed(() => {
  const sizes: Record<number, number> = { 1: 36, 2: 28, 3: 22, 4: 16, 5: 12 }
  return sizes[snapshot.value.level] ?? 36
})

const crossState = computed(() => {
  const s = snapshot.value
  if (s.sessionCompleted || s.paused) return 'dimmed'
  const stimulusVisible =
    s.phase === 'exposing' || (s.phase === 'awaiting' && (settings.value.gabor.static || settings.value.gabor.flicker))
  if (!stimulusVisible) return 'visible'
  return settings.value.gabor.permanentCross ? 'dimmed' : 'hidden'
})

function attach(): void {
  const gabor = gaborCanvas.value
  const overlay = overlayCanvas.value
  if (!gabor || !overlay) return
  const overlayCtx = overlay.getContext('2d')
  if (!overlayCtx) return
  session.attachArena({ gabor, overlay, overlayCtx })
}

function onResize(): void {
  session.resize()
}

onMounted(() => {
  attach()
  window.addEventListener('resize', onResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  session.detachArena()
})
</script>

<template>
  <div
    id="shell-arena"
    class="arena"
    role="application"
    aria-label="Visual stimulation arena"
    @click="session.primary()"
  >
    <canvas ref="gaborCanvas" class="arena__canvas" width="256" height="256" aria-hidden="true"></canvas>
    <canvas ref="overlayCanvas" class="arena__canvas" width="256" height="256" aria-hidden="true"></canvas>
    <FixationCross :state="crossState" :size="crossSize" />
    <Curtain :active="snapshot.curtainActive" />
    <div v-if="snapshot.paused" class="arena__watermark">PAUSE</div>
  </div>
</template>

<style scoped>
.arena {
  position: relative;
  width: min(54vh, 88vw);
  aspect-ratio: 1 / 1;
  border-radius: 14px;
  overflow: hidden;
  background: #7f7f7f;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.45);
  cursor: pointer;
  touch-action: none;
}

.arena__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.arena__watermark {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: clamp(24px, 5vw, 32px);
  font-weight: 800;
  letter-spacing: 0.08em;
  color: #ffffff;
  text-shadow: 0 0 12px rgba(26, 34, 47, 0.9);
  pointer-events: none;
}
</style>

