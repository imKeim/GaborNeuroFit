<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSession } from '../../../app/useSession'
import { SESSION_CAPABILITIES } from '../../../core/session/session-gate'
import { createSwipeTracker } from '../../gestures/swipe'
import { createEdgeHold, resolveEdgeNudge } from '../../gestures/edge-nudge'
import { startHeld } from '../../halo-hold'

const session = useSession()
const { snapshot, hud, settings, fusionTestActive, feedback, containerLevel } = session
const { t } = useI18n()

const gaborCanvas = ref<HTMLCanvasElement | null>(null)
const overlayCanvas = ref<HTMLCanvasElement | null>(null)
const containerEl = ref<HTMLElement | null>(null)
const dragging = ref(false)
const pressing = ref(false)
const didDrag = ref(false)
const fieldFocusVisible = ref(false)
let dragOriginX = 0
let dragOriginY = 0
let fusionDragging = false
let fusionLastY = 0

/**
 * `data-start-disabled` mirrors the legacy view controller, which copied the
 * attribute *before* writing the button property. The dataset therefore trails the
 * button by one synchronisation: on the first frame of a flash it still reports the
 * previous phase, and while the pause watermark is up it says `false`.
 */
const startDisabledMirror = ref(false)
let lastWrittenStartDisabled = false
watch(
  snapshot,
  () => {
    // The legacy controller runs one extra synchronisation when a session completes,
    // so the victory frame carries the live value instead of the lagging one.
    startDisabledMirror.value = snapshot.value.gate === 'completed'
      ? hud.value.primary.disabled
      : lastWrittenStartDisabled
    lastWrittenStartDisabled = hud.value.primary.disabled
  },
  { flush: 'pre' }
)

/** Legacy mirror of `#container.disabled`: the synoptophore rule is its own. */
const containerDisabled = computed(() => {
  const current = snapshot.value
  if (current.mode === 'synoptophore') return current.phase !== 'aligning' && current.phase !== 'pulling'
  return hud.value.primary.disabled
})

/** Port of `main:src/ui/view-controller.ts → resolveCrossState`. */
const crossState = computed(() => {
  const current = snapshot.value
  if (fusionTestActive.value) return 'visible'
  if (current.curtainActive) return 'hidden'
  if (current.mode === 'synoptophore') return 'hidden'

  if (current.mode === 'rds') {
    if (!settings.value.rds.permanentCross) return 'hidden'
    const stimulusActive = current.phase === 'awaiting' && current.gate === 'running'
    return stimulusActive ? 'white-halo' : 'hidden'
  }

  if (current.gate === 'paused') return 'dimmed'
  const stimulusVisible =
    current.phase === 'exposing' ||
    (current.phase === 'awaiting' && (settings.value.gabor.static || settings.value.gabor.flicker))
  if (stimulusVisible) return settings.value.gabor.permanentCross ? 'dimmed' : 'hidden'
  return 'visible'
})

/** Legacy `data-synop-state` uses `align` where the runtime says `aligning`. */
const synopState = computed(() => {
  const current = snapshot.value
  if (current.mode !== 'synoptophore') return 'idle'
  return current.phase === 'aligning' ? 'align' : current.phase
})

/** Gabor and RDS have a 180 ms pre-stimulus cue; the synoptophore's cue charge is a pull tick. */
const cueing = computed(() => {
  const current = snapshot.value
  if (current.gate !== 'running') return false
  if (current.mode !== 'gabor' && current.mode !== 'rds') return false
  return current.phase === 'cueing'
})

/** The rotating halo follows the pre-stimulus cue and both press-and-hold surfaces. */
const haloActive = computed(() => cueing.value || pressing.value || startHeld.value)

const canDrag = computed(() => {
  const caps = SESSION_CAPABILITIES[snapshot.value.gate]
  return snapshot.value.mode === 'synoptophore' && snapshot.value.phase === 'aligning' && caps.drag
})

/**
 * The answer surface of `main:src/ui/controls.ts`: the legacy build read every swipe
 * on the workspace as a left/right answer in Gabor and RDS. The synoptophore and the
 * L/R test own their own gestures (a swipe there would fight the target drag), and a
 * paused or finished block refuses answers in the gate table itself.
 */
const swipeArmed = computed(() => {
  if (snapshot.value.mode === 'synoptophore') return false
  if (fusionTestActive.value) return false
  return SESSION_CAPABILITIES[snapshot.value.gate].answer
})

const swipeTracker = createSwipeTracker()

/**
 * Border nudge pad of the synoptophore: a tap in the outer quarter of the arena
 * shifts the target one logical pixel (corners on both axes), a hold repeats at
 * 20 Hz after 250 ms, and the middle half keeps the regular drag. The legacy build
 * kept the same edge-hold in `main:src/controller/interaction.ts` (decision 34).
 */
const edgeHold = createEdgeHold(({ dx, dy }) => {
  if (canDrag.value) session.moveTarget(dx, dy)
})

/** A hold must not outlive the alignment: pause, mode swap, lock switch or finish. */
watch(canDrag, (allowed) => {
  if (!allowed) edgeHold.stop()
})

/**
 * A resolved swipe already answered the trial. Chromium does not raise a click after
 * a touch that travelled, Safari does, and the click would otherwise fall through to
 * `primary()`. The flag is cleared on the next press, so a browser that raises no
 * click can never swallow a later tap.
 */
let swipeAnswered = false

const pointerTime = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/**
 * The click gate of the synoptophore surface: a tap on the running alignment arena
 * is a no-op because the surface belongs to the target drag. Paused and completed
 * blocks are not alignment manipulation: the field stays a button there and goes
 * through the same `primary()` path as the Start button (paused resumes, completed
 * resets to the idle start screen and needs a second click to start).
 */
const arenaGesture = computed(
  () =>
    snapshot.value.mode === 'synoptophore' &&
    snapshot.value.phase === 'aligning' &&
    snapshot.value.gate === 'running'
)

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

let arenaObserver: ResizeObserver | null = null

function onPointerDown(event: PointerEvent): void {
  if (event.isPrimary) pressing.value = true
  if (fusionTestActive.value) {
    fusionDragging = true
    fusionLastY = event.clientY
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    return
  }
  swipeAnswered = false
  // A drag flag is per gesture: a stale `true` from the last alignment drag must
  // never swallow the first click on a completed or paused field.
  didDrag.value = false
  if (swipeArmed.value) swipeTracker.start(event.pointerId, event.clientX, event.clientY, pointerTime())
  if (!canDrag.value) return
  dragging.value = true
  dragOriginX = event.clientX
  dragOriginY = event.clientY
  const element = event.currentTarget as HTMLElement
  session.beginDrag()
  element.setPointerCapture(event.pointerId)
  edgeHold.stop()
  const nudge = resolveEdgeNudge(element.getBoundingClientRect(), event.clientX, event.clientY)
  if (nudge) edgeHold.start(nudge)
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
  // A border hold owns the gesture until the finger travels 8 logical pixels:
  // micro-movement of a held thumb must not overwrite the repeated steps.
  if (edgeHold.move(dx, dy)) return
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) didDrag.value = true
  session.dragTo(dx, dy)
}

/** Shared tail of pointer up/cancel: finish whatever drag is in flight. */
function endPointer(): void {
  if (fusionDragging) {
    fusionDragging = false
    return
  }
  edgeHold.stop()
  if (!dragging.value) return
  dragging.value = false
  session.endDrag()
}

function onPointerUp(event: PointerEvent): void {
  if (event.isPrimary) pressing.value = false
  if (swipeArmed.value) {
    const direction = swipeTracker.end(event.pointerId, event.clientX, event.clientY, pointerTime())
    if (direction !== null) {
      swipeAnswered = true
      session.answer(direction)
      return
    }
  }
  endPointer()
}

function onPointerCancel(event: PointerEvent): void {
  if (event.isPrimary) pressing.value = false
  swipeTracker.cancel(event.pointerId)
  endPointer()
}

function releaseArenaPress(): void {
  pressing.value = false
}

/** Keyboard focus lights the same halo as a press; pointer clicks stay unlit. */
function onArenaFocus(event: FocusEvent): void {
  fieldFocusVisible.value = (event.currentTarget as HTMLElement).matches(':focus-visible')
}

function onArenaBlur(): void {
  fieldFocusVisible.value = false
}

function onArenaClick(): void {
  if (swipeAnswered) {
    swipeAnswered = false
    return
  }
  if (fusionTestActive.value) return
  if (didDrag.value) {
    didDrag.value = false
    return
  }
  if (arenaGesture.value) return
  // One entry for the field, the Start button and Space/Enter: `primary()` already
  // resets a completed block to idle; the next click starts the first trial.
  session.primary()
}

onMounted(() => {
  attach()
  window.addEventListener('resize', onResize)
  window.addEventListener('pointerup', releaseArenaPress)
  window.addEventListener('pointercancel', releaseArenaPress)
  window.addEventListener('blur', releaseArenaPress)
  /**
   * The canvas buffer must follow the field's real box, and the box is now sized by
   * the workspace it sits in (container-query units), so its own size can settle a
   * frame after the window resize event: on a resize that grows the field the window
   * listener measures the old side and the bitmap stays smaller than the CSS box.
   * Observing the element closes that gap for every cause — window resize, the
   * calibration fit's inline sizing, a dock that reflows.
   */
  if (typeof ResizeObserver !== 'undefined' && containerEl.value) {
    arenaObserver = new ResizeObserver(() => session.resize())
    arenaObserver.observe(containerEl.value)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  window.removeEventListener('pointerup', releaseArenaPress)
  window.removeEventListener('pointercancel', releaseArenaPress)
  window.removeEventListener('blur', releaseArenaPress)
  releaseArenaPress()
  edgeHold.stop()
  arenaObserver?.disconnect()
  arenaObserver = null
  session.detachArena()
})
</script>

<template>
  <!-- Section: Clinical Foveation Workspace -->
  <main id="workspace" role="main" aria-label="Visual Stimulation Arena" :class="{ 'halo-active': haloActive, 'field-focus': fieldFocusVisible }">
    <div
      id="container"
      ref="containerEl"
      tabindex="0"
      role="region"
      :aria-label="t('ariaArena')"
      :data-app-mode="snapshot.mode"
      :data-paused="String(snapshot.gate === 'paused')"
      :data-curtain-active="String(snapshot.curtainActive)"
      :data-level="String(containerLevel)"
      :data-synop-state="synopState"
      :data-session-completed="String(snapshot.gate === 'completed')"
      :data-start-disabled="String(startDisabledMirror)"
      :data-cross-state="crossState"
      :class="{
        disabled: snapshot.gate !== 'paused' && containerDisabled,
        'paused-state': snapshot.gate === 'paused',
        dragging,
        'success-pulse': feedback === 'success',
        'error-shake': feedback === 'error',
        'calibration-active': fusionTestActive,
        cueing,
      }"
      @click="onArenaClick"
      @focus="onArenaFocus"
      @blur="onArenaBlur"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
    >
      <!-- Logic: GPU Hardware-Accelerated Bottom Layer (WebGL) -->
      <canvas id="gaborCanvas" ref="gaborCanvas" width="256" height="256" aria-hidden="true"></canvas>
      <!-- Logic: HUD Transparent Top Layer (Canvas 2D) -->
      <canvas id="overlayCanvas" ref="overlayCanvas" width="256" height="256" aria-hidden="true"></canvas>

      <!-- Logic: Protective Rest Shutter (Melts dynamically to avoid visual shock) -->
      <div id="calibration-curtain" :class="{ active: snapshot.curtainActive }" aria-hidden="true"></div>

      <div id="pause-watermark" :class="{ active: snapshot.gate === 'paused' && !fusionTestActive }" data-i18n="pauseWatermark" aria-hidden="true">{{ t('pauseWatermark') }}</div>

      <div id="cross" class="cross-dimmed" aria-hidden="true">
        <!-- One vector glyph: the pale outline is a single stroke under the whole
             plus, so the dark core can never be cut by a sibling's outline, and
             the fixed 2.4 px core stays crisp at every stage and browser zoom. -->
        <svg class="cross-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path class="cross-glyph__halo" d="M12 4.8V19.2M4.8 12H19.2" vector-effect="non-scaling-stroke" />
          <path class="cross-glyph__core" d="M12 4.8V19.2M4.8 12H19.2" vector-effect="non-scaling-stroke" />
        </svg>
      </div>
    </div>
  </main>
</template>
