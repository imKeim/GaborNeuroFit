<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import Curtain from './Curtain.vue'
import FixationCross from './FixationCross.vue'
import { useSession } from '../../../app/useSession'

const session = useSession()
const { snapshot, settings, fusionTestActive, feedback } = session

const gaborCanvas = ref<HTMLCanvasElement | null>(null)
const overlayCanvas = ref<HTMLCanvasElement | null>(null)
const dragging = ref(false)
const didDrag = ref(false)
let dragOriginX = 0
let dragOriginY = 0
let fusionDragging = false
let fusionLastY = 0

const crossSize = computed(() => {
  const sizes: Record<number, number> = { 1: 36, 2: 28, 3: 22, 4: 16, 5: 12 }
  const level = snapshot.value.mode === 'gabor' ? snapshot.value.level : 1
  return sizes[level] ?? 36
})

const crossState = computed(() => {
  const s = snapshot.value
  if (s.mode !== 'gabor') return s.mode === 'rds' && s.phase !== 'idle' ? 'white-halo' : 'visible'
  if (s.sessionCompleted || s.paused) return 'dimmed'
  const stimulusVisible =
    s.phase === 'exposing' || (s.phase === 'awaiting' && (settings.value.gabor.static || settings.value.gabor.flicker))
  if (!stimulusVisible) return 'visible'
  return settings.value.gabor.permanentCross ? 'dimmed' : 'hidden'
})

const canDrag = computed(() => snapshot.value.mode === 'synoptophore' && snapshot.value.phase === 'aligning')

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

function onPointerDown(event: PointerEvent): void {
  if (fusionTestActive.value) {
    fusionDragging = true
    fusionLastY = event.clientY
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    return
  }
  if (!canDrag.value) return
  dragging.value = true
  didDrag.value = false
  dragOriginX = event.clientX
  dragOriginY = event.clientY
  session.beginDrag()
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (fusionDragging) {
    const delta = (fusionLastY - event.clientY) * 0.4
    fusionLastY = event.clientY
    if (delta !== 0) session.adjustStrongBalance(delta)
    return
  }
  if (!dragging.value) return
  const element = event.currentTarget as HTMLElement
  const ratio = 256 / Math.max(1, element.clientWidth)
  const dx = Math.round((event.clientX - dragOriginX) * ratio)
  const dy = Math.round((event.clientY - dragOriginY) * ratio)
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) didDrag.value = true
  session.dragTo(dx, dy)
}

function onPointerUp(): void {
  if (fusionDragging) {
    fusionDragging = false
    return
  }
  if (!dragging.value) return
  dragging.value = false
  session.endDrag()
}

function onArenaClick(): void {
  if (fusionTestActive.value) return
  if (didDrag.value) {
    didDrag.value = false
    return
  }
  if (canDrag.value) return
  session.primary()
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
    :class="`arena--${feedback}`"
    role="application"
    aria-label="Visual stimulation arena"
    @click="onArenaClick"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <canvas ref="gaborCanvas" class="arena__canvas" width="256" height="256" aria-hidden="true"></canvas>
    <canvas ref="overlayCanvas" class="arena__canvas" width="256" height="256" aria-hidden="true"></canvas>
    <FixationCross :state="crossState" :size="crossSize" />
    <Curtain :active="snapshot.curtainActive" />
    <div v-if="snapshot.paused && !fusionTestActive" class="arena__watermark">PAUSE</div>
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

.arena--success {
  animation: arena-success 0.36s ease-out;
}

.arena--error {
  animation: arena-error 0.36s ease-in-out;
}

@keyframes arena-success {
  0% { box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.65); }
  100% { box-shadow: 0 0 0 22px rgba(34, 197, 94, 0); }
}

@keyframes arena-error {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-6px); }
  75% { transform: translateX(6px); }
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

