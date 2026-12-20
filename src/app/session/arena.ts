/**
 * @file arena.ts
 * @description Canvas arena of the shell: the single owner of the render port, the
 * stimulus seed and the one animation-frame handle. The composition root keeps the
 * clinical state; everything the arena reads arrives as a `Ref` or as a getter and is
 * resolved at call time.
 *
 * Three invariants hold here and are cheap to break:
 * - `renderPort()` is rebuilt on every call and reads `arena.value` right then:
 *   `attach` swaps the canvases after mount, and a cached port would paint the
 *   first frame of the new element on the old bitmap.
 * - `repaintArenaFrame()` never calls `ensureGaborStimulus()`: the seed is re-rolled
 *   only where the reference rolls it, otherwise the orientation changes between
 *   frames.
 * - `frameHandle` and the loop locals have exactly one owner, this module. `stopLoop`
 *   cancels and zeroes the handle, so a mode swap can never leave two loops running.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { shallowRef, type Ref } from 'vue';
import type { ClockPort } from '../../ports/clock.port';
import type { SettingsV2 } from '../../core/settings/schema';
import type { AppMode, EyeSide } from '../../core/types/clinical';
import type { GaborPhase, RdsPhase, SynopPhase } from '../../core/types/runtime';
import { createRenderAdapter } from '../../adapters/canvas/render.adapter';
import { createGaborStimulus } from '../../core/psychometrics/gabor-stimulus';
import { sessionGate } from '../../core/session/session-gate';
import { selectArenaFrame } from '../arena-frame';

const FLICKER_FREQUENCY = 0.062831853;
const FLICKER_STEP = 0.0072;
const RDS_NOISE_INTERVAL = 55;
/** The answered shape melts in place well inside the 300 ms feedback beat. */
const RDS_DISSOLVE_MS = 240;

/** Canvases handed over by `Arena.vue` once it is mounted. */
export interface ArenaElements {
    gabor: HTMLCanvasElement;
    overlay: HTMLCanvasElement;
    overlayCtx: CanvasRenderingContext2D;
}

export interface ArenaDeps {
    readonly clock: ClockPort;
    readonly settings: Ref<SettingsV2>;
    readonly mode: Ref<AppMode>;
    readonly paused: Ref<boolean>;
    readonly completed: Ref<boolean>;
    readonly fusionTest: Ref<boolean>;
    readonly phase: () => GaborPhase | RdsPhase | SynopPhase;
    readonly isStatic: () => boolean;
    readonly gaborAnimated: () => boolean;
    readonly gabor: {
        phase: Ref<GaborPhase>;
        level: Ref<number>;
        contrast: Ref<number>;
        angleDeg: Ref<number>;
        frequency: Ref<number>;
        sigma: Ref<number>;
        aspectRatio: Ref<number>;
        offsetX: Ref<number>;
        offsetY: Ref<number>;
    };
    readonly rds: {
        phase: Ref<RdsPhase>;
        disparity: Ref<number>;
        targetSide: Ref<EyeSide>;
        targetY: Ref<number>;
        driftX: Ref<number>;
        driftY: Ref<number>;
    };
    readonly synop: {
        phase: Ref<SynopPhase>;
        targetX: Ref<number>;
        targetY: Ref<number>;
    };
}

export interface ArenaRenderer {
    attach(elements: ArenaElements): void;
    detach(): void;
    renderIdle(): void;
    renderStimulus(): void;
    repaintArenaFrame(): void;
    resize(): void;
    stopLoop(): void;
    /**
     * Restarts the loop belonging to the current phase after the runtime was resumed
     * (a sheet closed, a manual pause lifted). The arena owns the loop, so it decides;
     * a phase that owns no loop is left as is.
     */
    resumeLoop(): void;
    drawGaborFrame(centralContrast: number, phaseOffset: number): void;
    drawRds(shuffleNoise: boolean, hideShape: boolean, disparity?: number, dissolve?: number): void;
    /**
     * Melts the hidden stereogram shape in place: the same noise grid, the fringe
     * eroding from the square's edge into the anchor noise, then the loop stops.
     * Called when the trial is answered.
     */
    dissolveRdsShape(): void;
    drawSynoptophore(factor: number): void;
    /**
     * Repaints the synoptophore target after a coordinate update. While the flicker
     * loop owns the frame it is a no-op (the next RAF tick reads the new position);
     * a static frame is painted once with the resting factor.
     */
    syncSynoptophore(): void;
    startGaborLoop(): void;
    startRdsLoop(): void;
    startSynopLoop(): void;
    setReuseStimulus(value: boolean): void;
    resetStimulusReuse(): void;
}

export function createArenaRenderer(deps: ArenaDeps): ArenaRenderer {
    const {
        clock,
        settings,
        mode,
        paused,
        completed,
        fusionTest,
        phase,
        isStatic,
        gaborAnimated,
        gabor: gaborState,
        rds,
        synop,
    } = deps;

    const arena = shallowRef<ArenaElements | null>(null);

    let reuseStimulus = false;
    let frameHandle = 0;
    let loopStart = 0;
    let flankerPhase = 0;
    let rdsNoiseAt = 0;
    /** A new RDS trial always draws one fresh field, even with boiling noise off. */
    let rdsFreshNoise = false;

    /**
     * Built on every call and reads `arena.value` at that moment: `attach` replaces
     * the canvases after mount, and a cached port would leave the first frame on a
     * null bitmap.
     */
    const renderPort = () =>
        createRenderAdapter({
            gaborCanvas: arena.value?.gabor ?? null,
            overlayCanvas: arena.value?.overlay ?? null,
            overlayCtx: arena.value?.overlayCtx ?? null,
            settings: () => settings.value,
        });

    function renderIdle(): void {
        stopLoop();
        rdsFreshNoise = false;
        if (mode.value === 'rds') {
            // The resting RDS frame lives on the transparent overlay. Clear the WebGL
            // canvas underneath too so a Gabor patch from the outgoing mode can never
            // survive hidden behind the dots (or leak when the overlay is cleared).
            renderPort().idle('rds', false);
            renderPort().rds({
                disparity: 0,
                dotSize: settings.value.rds.dotSize,
                density: settings.value.rds.density,
                targetSide: rds.targetSide.value,
                targetY: rds.targetY.value,
                driftX: 0,
                driftY: 0,
                floating: false,
                // Keep the grid the patient just answered: a reshuffle here painted a
                // second, unrelated stereogram before the next trial even started.
                shuffleNoise: false,
                hideShape: true,
            });
            return;
        }
        renderPort().idle(mode.value, mode.value === 'gabor' ? settings.value.gabor.fusionLock : false);
    }

    function renderStimulus(): void {
        if (mode.value === 'gabor') {
            ensureGaborStimulus();
            renderPort().resize();
            drawGaborFrame(gaborState.contrast.value, 0);
            startGaborLoop();
            return;
        }
        if (mode.value === 'rds') {
            prepareRdsTrial();
            startRdsLoop();
            return;
        }
        // The synoptophore loop draws its own first frame; a pre-painted factor=1
        // frame would read as a bright flash before the flicker even starts.
        startSynopLoop();
    }

    /**
     * Paints whatever the arena is supposed to show right now, without touching the
     * canvas bitmaps: `selectArenaFrame` answers what that is — a static frame is
     * repainted with the renderer that produced it, a running RAF loop is left alone
     * because it repaints itself on its next frame.
     *
     * Two kinds of change land here, which is why it is one function: a layout change
     * (the bitmap was cleared) and a settings write (the picture has to be derived
     * again — the calibration sliders were dead on screen without this, `main` did it
     * in `onSyncCallback`). A full bitmap rebuild (`renderPort().resize()`) happens
     * on a layout change (`resize()`), on a new trial (`renderStimulus`,
     * `prepareRdsTrial`) and on `attach()`; a repaint must never resize.
     */
    function repaintArenaFrame(): void {
        switch (
            selectArenaFrame({
                mode: mode.value,
                phase: phase(),
                gate: sessionGate({ completed: completed.value, paused: paused.value }),
                fusionTest: fusionTest.value,
                gaborAnimated: gaborAnimated(),
                gaborStatic: isStatic(),
                synopFlicker: settings.value.synop.flicker,
            })
        ) {
            case 'fusion-test':
                renderPort().fusionTest(mode.value);
                break;
            case 'live':
                break;
            case 'idle':
                renderIdle();
                break;
            case 'gabor':
                // The parameters of the live trial are already in `angleDeg` /
                // `frequency` / `sigma`: repaint them as they are. `ensureGaborStimulus`
                // must not run here — it re-rolls the orientation whenever
                // `reuseStimulus` is false, and a repaint must never change the patch.
                drawGaborFrame(gaborState.contrast.value, 0);
                break;
            case 'synoptophore':
                drawSynoptophore(1);
                break;
        }
    }

    /**
     * Rebuilds the canvas bitmaps after a layout change (window resize, calibration
     * fit). Assigning `canvas.width` clears the bitmap, so whatever the arena was
     * showing has to be painted again.
     */
    function resize(): void {
        renderPort().resize();
        repaintArenaFrame();
    }

    // ================= Gabor =================

    function ensureGaborStimulus(): void {
        if (reuseStimulus) return;
        const stimulus = createGaborStimulus({
            level: gaborState.level.value,
            contrast: gaborState.contrast.value,
            dynamicLevelDrift: settings.value.gabor.dynamicLevelDrift,
            densityVariance: settings.value.gabor.densityVariance,
            shapeVariance: settings.value.gabor.shapeVariance,
            peripheral: settings.value.gabor.peripheral,
        });
        gaborState.angleDeg.value = stimulus.angleDeg;
        gaborState.frequency.value = stimulus.frequency;
        gaborState.sigma.value = stimulus.sigma;
        gaborState.aspectRatio.value = stimulus.aspectRatio;
        gaborState.offsetX.value = stimulus.offsetX;
        gaborState.offsetY.value = stimulus.offsetY;
    }

    /**
     * A persistent Gabor patch (static, 10 Hz flicker or dynamic crowding) stays
     * painted through the answer, the 300 ms feedback, the 900 ms auto-advance and
     * the next cueing until the next stimulus replaces it or the block closes.
     * The loop owns every frame while that patch is on the arena; stopping it in
     * feedback/advancing/cueing froze a still-visible patch mid-cycle.
     */
    function gaborLoopVisible(): boolean {
        const phase = gaborState.phase.value;
        if (phase === 'idle' || phase === 'completed') return false;
        return isStatic() || phase === 'exposing';
    }

    function drawGaborFrame(centralContrast: number, phaseOffset: number): void {
        renderPort().gabor({
            angleDeg: gaborState.angleDeg.value,
            contrast: centralContrast,
            flankerContrast: gaborState.contrast.value,
            frequency: gaborState.frequency.value,
            sigma: gaborState.sigma.value,
            offsetX: gaborState.offsetX.value,
            offsetY: gaborState.offsetY.value,
            flankerPhaseOffset: phaseOffset,
            aspectRatio: gaborState.aspectRatio.value,
            hideCentral: false,
        });
    }

    function startGaborLoop(): void {
        const gabor = settings.value.gabor;
        const animate = gaborAnimated();
        if (!animate || frameHandle !== 0) return;

        loopStart = clock.now();
        const tick = (): void => {
            frameHandle = 0;
            if (paused.value || mode.value !== 'gabor') return;

            const elapsed = clock.now() - loopStart;
            if (gabor.crowding.enabled && gabor.crowding.dynamic) {
                flankerPhase = (elapsed * FLICKER_STEP) % (2 * Math.PI);
            }
            const central = gabor.flicker ? gaborState.contrast.value * Math.sin(elapsed * FLICKER_FREQUENCY) : gaborState.contrast.value;
            drawGaborFrame(central, flankerPhase);

            const visible = gaborLoopVisible();
            if (visible && !paused.value) frameHandle = requestAnimationFrame(tick);
        };
        frameHandle = requestAnimationFrame(tick);
    }

    // ================= RDS =================

    function prepareRdsTrial(): void {
        renderPort().resize();
        rdsFreshNoise = true;
        const side: EyeSide = Math.random() < 0.5 ? 'left' : 'right';
        rds.targetSide.value = side;

        const dotSize = settings.value.rds.dotSize || 4;
        const rows = Math.floor(256 / dotSize);
        const squareSize = Math.floor(rows * 0.375);
        const halfSquare = Math.floor(squareSize / 2);
        const maxOffset = Math.floor(rows / 2) - halfSquare - 2;

        let targetY = 0;
        if (settings.value.rds.randomizeVertical && maxOffset > 0) {
            targetY = Math.floor(Math.random() * (2 * maxOffset + 1)) - maxOffset;
        }
        rds.targetY.value = targetY;
        rds.driftX.value = 0;
        rds.driftY.value = 0;
    }

    function drawRds(shuffleNoise: boolean, hideShape: boolean, disparity = rds.disparity.value, dissolve = 0): void {
        renderPort().rds({
            disparity,
            dotSize: settings.value.rds.dotSize,
            density: settings.value.rds.density,
            targetSide: rds.targetSide.value,
            targetY: rds.targetY.value,
            driftX: rds.driftX.value,
            driftY: rds.driftY.value,
            floating: settings.value.rds.floating,
            shuffleNoise,
            hideShape,
            dissolve,
        });
    }

    /**
     * The answer ends the trial, not the picture: the noise grid stays exactly as the
     * patient saw it and only the hidden shape melts away. Reshuffling here used to
     * replace the stereogram with a second, unrelated dot field before the next trial.
     *
     * The melt erodes the coloured fringe from the square's outer edge inward and
     * dissolves it into the anchor noise — in place, no lateral travel — while the
     * renderer splits the disparity between the eyes so both sides converge on the
     * shape's own centre. The animation is finite (one shot, ~240 ms), so the resting
     * frame stays still.
     */
    function dissolveRdsShape(): void {
        stopLoop();
        if (mode.value !== 'rds') return;
        const from = rds.disparity.value;
        if (from <= 0) {
            drawRds(false, true);
            return;
        }
        const started = clock.now();
        const tick = (): void => {
            frameHandle = 0;
            if (mode.value !== 'rds' || paused.value) return;
            const progress = Math.min(1, (clock.now() - started) / RDS_DISSOLVE_MS);
            if (progress >= 1) {
                drawRds(false, true);
                return;
            }
            // Ease-out cubic: the fringe starts to give way immediately, then settles
            // softly into the field instead of stopping dead.
            const eased = 1 - (1 - progress) ** 3;
            drawRds(false, false, from, eased);
            frameHandle = requestAnimationFrame(tick);
        };
        frameHandle = requestAnimationFrame(tick);
    }

    function startRdsLoop(): void {
        stopLoop();
        loopStart = clock.now();
        rdsNoiseAt = loopStart;

        const tick = (): void => {
            frameHandle = 0;
            if (paused.value || mode.value !== 'rds') return;
            if (rds.phase.value !== 'awaiting') return;

            const now = clock.now();
            const elapsed = now - loopStart;

            if (settings.value.rds.floating) {
                const dotSize = settings.value.rds.dotSize || 4;
                const rows = Math.floor(256 / dotSize);
                const squareSize = Math.floor(rows * 0.28);
                const halfSquare = Math.floor(squareSize / 2);
                const amplitudeX = Math.max(1, Math.floor(rows * 0.09));
                const amplitudeY = Math.max(1, Math.floor(rows / 2) - halfSquare - 2);
                const speed: Record<string, number> = { slow: 1.5, medium: 1.0, fast: 0.6 };
                const coefficient = speed[settings.value.rds.floatSpeed] ?? 1.0;
                rds.driftX.value = Math.round(bounce(elapsed, 4800 * coefficient, amplitudeX));
                rds.driftY.value = Math.round(bounce(elapsed, 7100 * coefficient, amplitudeY));
            }

            // The switch controls the whole boiling animation: with it off the
            // trial keeps the single field prepared on its first frame. A resumed
            // loop (sheet closed, pause lifted) must not reshuffle mid-trial either.
            const reshuffle =
                rdsFreshNoise || (settings.value.rds.dynamic && now - rdsNoiseAt >= RDS_NOISE_INTERVAL);
            if (reshuffle) {
                rdsFreshNoise = false;
                rdsNoiseAt = now;
            }
            drawRds(reshuffle, false);

            frameHandle = requestAnimationFrame(tick);
        };

        frameHandle = requestAnimationFrame(tick);
    }

    function bounce(elapsed: number, period: number, amplitude: number): number {
        const t = (elapsed / period) % 1.0;
        return t < 0.5 ? -amplitude + (t / 0.5) * (2 * amplitude) : amplitude - ((t - 0.5) / 0.5) * (2 * amplitude);
    }

    // ================= Synoptophore =================

    function drawSynoptophore(factor: number): void {
        renderPort().synop({ targetX: synop.targetX.value, targetY: synop.targetY.value, flickerFactor: factor });
    }

    function syncSynoptophore(): void {
        if (mode.value !== 'synoptophore') return;
        if (synop.phase.value !== 'aligning' && synop.phase.value !== 'pulling') return;
        // The running flicker loop reads targetX/Y on its next frame; repainting here
        // with factor 1 would inject a bright frame into the 10 Hz cycle.
        if (frameHandle !== 0) return;
        drawSynoptophore(1);
    }

    function startSynopLoop(): void {
        if (!settings.value.synop.flicker) {
            stopLoop();
            drawSynoptophore(1);
            return;
        }
        // Already animating: keep the phase monotonic instead of restarting from 0.
        if (frameHandle !== 0) return;
        stopLoop();
        loopStart = clock.now();
        const tick = (): void => {
            frameHandle = 0;
            if (paused.value || mode.value !== 'synoptophore') return;
            if (synop.phase.value !== 'aligning' && synop.phase.value !== 'pulling') return;
            const elapsed = clock.now() - loopStart;
            drawSynoptophore(Math.sin(elapsed * FLICKER_FREQUENCY));
            frameHandle = requestAnimationFrame(tick);
        };
        frameHandle = requestAnimationFrame(tick);
    }

    // ================= Lifetime =================

    function stopLoop(): void {
        if (frameHandle !== 0) {
            cancelAnimationFrame(frameHandle);
            frameHandle = 0;
        }
    }

    /**
     * Re-arms the loop the current phase owns. `stopLoop` freezes the frame whenever a
     * sheet opens or the session pauses; resuming the machine alone does not bring the
     * animation back, so a frozen dot field used to sit behind a "trial is running"
     * label until the next trial. Each starter guards its own preconditions, so this
     * only has to name the phase that owns a loop.
     */
    function resumeLoop(): void {
        if (paused.value) return;
        if (mode.value === 'rds') {
            if (rds.phase.value === 'awaiting') startRdsLoop();
            return;
        }
        if (mode.value === 'gabor') {
            if (gaborLoopVisible()) startGaborLoop();
            return;
        }
        if (synop.phase.value === 'aligning' || synop.phase.value === 'pulling') startSynopLoop();
    }

    function attach(elements: ArenaElements): void {
        arena.value = elements;
        renderPort().resize();
        renderIdle();
    }

    function detach(): void {
        stopLoop();
        arena.value = null;
    }

    /** The primary button keeps the patch of an answered trial (`reuseStimulus`). */
    function setReuseStimulus(value: boolean): void {
        reuseStimulus = value;
    }

    /** A reset returns to a freshly rolled patch on the next stimulus render. */
    function resetStimulusReuse(): void {
        reuseStimulus = false;
    }

    return {
        attach,
        detach,
        renderIdle,
        renderStimulus,
        repaintArenaFrame,
        resize,
        stopLoop,
        resumeLoop,
        drawGaborFrame,
        drawRds,
        dissolveRdsShape,
        drawSynoptophore,
        syncSynoptophore,
        startGaborLoop,
        startRdsLoop,
        startSynopLoop,
        setReuseStimulus,
        resetStimulusReuse,
    };
}
