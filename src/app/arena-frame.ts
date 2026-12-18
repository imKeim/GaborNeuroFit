/**
 * @file arena-frame.ts
 * @description Single decision point for the question "what is on the arena right
 * now?". The shell needs it after every layout change: assigning
 * `canvas.width/height` clears the bitmap, so whatever was painted before the
 * resize has to be painted again — unless a RAF loop owns the frame and will
 * repaint it on its next tick by itself.
 *
 * The answer is derived from the machine phase and the settings only. It is a pure
 * function so the matrix can be unit-tested without a canvas; the drawing itself
 * stays in `useSession`.
 *
 * Every frame kind maps to a renderer the shell already uses:
 * - `fusion-test`   → `renderPort().fusionTest(mode)`
 * - `live`          → nothing: the running loop repaints on its next frame
 * - `idle`          → `renderIdle()` (neutral arena, RDS resting stereogram, pause)
 * - `gabor`         → `drawGaborFrame()`: a static patch painted exactly once
 * - `synoptophore`  → `drawSynoptophore(1)`: static vergence targets
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { AppMode } from '../core/types/clinical';
import type { SessionGate } from '../core/session/session-gate';
import type { GaborPhase, RdsPhase, SynopPhase } from '../core/types/runtime';

/** What has to be repainted after the canvas bitmaps were rebuilt. */
export type ArenaFrame = 'fusion-test' | 'live' | 'idle' | 'gabor' | 'synoptophore';

export interface ArenaFrameInput {
    readonly mode: AppMode;
    /** Phase of the machine of `mode` (`useSession.activePhase`). */
    readonly phase: GaborPhase | RdsPhase | SynopPhase;
    /** Derived lifecycle gate: pause and completion both keep the resting frame. */
    readonly gate: SessionGate;
    /** The L/R calibration card owns the arena. */
    readonly fusionTest: boolean;
    /** `gabor.flicker || (gabor.crowding.enabled && gabor.crowding.dynamic)`. */
    readonly gaborAnimated: boolean;
    /** `gabor.static || gabor.flicker` — the patch stays until the next idle render. */
    readonly gaborStatic: boolean;
    /** `synop.flicker`: the counter-phase loop animates the targets. */
    readonly synopFlicker: boolean;
}

/**
 * Gabor: the patch is on the arena between a `render('stimulus')` effect and the
 * next `render('idle')` one. A static trial (and the 10 Hz flicker, which the
 * machine treats as static) gets its stimulus when the cue ends and keeps it
 * through the answer and the auto-advance, until the completed state clears it.
 * A timed flash is cleared by `EXPOSURE_DONE`, so only `exposing` shows it.
 */
function gaborPatchOnArena(input: ArenaFrameInput): boolean {
    if (input.gaborStatic) return input.phase !== 'idle' && input.phase !== 'completed';
    return input.phase === 'exposing';
}

/**
 * A running loop repaints itself; a repaint here would only double-draw. Only the
 * phases the loop actually keeps ticking are delegated: the synoptophore flicker
 * while aligning or pulling, the RDS noise/drift loop while awaiting, and the
 * Gabor loop while exposing or while a persistent patch is up (it keeps flickering
 * through feedback, auto-advance and the next cueing until replaced or closed).
 */
function loopOwnsFrame(input: ArenaFrameInput): boolean {
    if (input.mode === 'synoptophore') return input.synopFlicker && (input.phase === 'aligning' || input.phase === 'pulling');
    if (input.mode === 'rds') return input.phase === 'awaiting';
    if (!input.gaborAnimated) return false;
    if (input.gaborStatic) return input.phase !== 'idle' && input.phase !== 'completed';
    return input.phase === 'exposing';
}

export function selectArenaFrame(input: ArenaFrameInput): ArenaFrame {
    // The L/R card is painted over a paused shell; it wins over the pause.
    if (input.fusionTest) return 'fusion-test';
    // A finished block keeps the resting frame: the fatigue timer closes it mid-phase,
    // and a repaint must not revive that phase behind the completed curtain. A paused
    // trial owns no frame of its own (decision R43).
    if (input.gate !== 'running') return 'idle';
    // The rest curtain covers these two, the arena shows its resting state.
    if (input.phase === 'idle' || input.phase === 'completed') return 'idle';

    if (input.mode === 'rds') return loopOwnsFrame(input) ? 'live' : 'idle';

    if (input.mode === 'gabor') {
        if (!gaborPatchOnArena(input)) return 'idle';
        return loopOwnsFrame(input) ? 'live' : 'gabor';
    }

    // Synoptophore: aligning and pulling hold a static frame when flicker is off.
    if (input.phase !== 'aligning' && input.phase !== 'pulling') return 'idle';
    return loopOwnsFrame(input) ? 'live' : 'synoptophore';
}
