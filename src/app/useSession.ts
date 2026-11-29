/**
 * @file useSession.ts
 * @description Composition root of the reactive shell. Owns the settings tree, one
 * machine runtime per modality, the session counters and the adaptation of machine
 * effects to the audio / render / repository ports.
 *
 * The interface never mutates clinical state directly: it calls `primary`, `answer`,
 * `moveTarget` and the system actions below, exactly like a controller would.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU GPL v3
 */

import { computed, ref, shallowRef, type ComputedRef, type Ref } from 'vue';
import { useShellUi } from '../ui/stores/ui.store';
import { SettingsRepository, resolveLanguage } from '../core/settings/settings-repository';
import { createLocalStorageAdapter } from '../adapters/storage.local.adapter';
import type { SettingsV2 } from '../core/settings/schema';
import { gaborMachine, type GaborContext, type GaborEvent } from '../core/fsm/gabor.machine';
import { rdsMachine, type RdsContext, type RdsEvent } from '../core/fsm/rds.machine';
import { synopMachine, type SynopContext, type SynopEvent } from '../core/fsm/synop.machine';
import { SessionRuntime } from '../core/session/session-runtime';
import type { Effect } from '../core/fsm/effects';
import { browserClock } from '../adapters/clock.browser.adapter';
import { applyGaborTrial, flashDurationMs, minContrastFor } from '../core/psychometrics/gabor-staircase';
import { applyRdsTrial, levelFromDisparity } from '../core/psychometrics/rds-staircase';
import { createGaborStimulus } from '../core/psychometrics/gabor-stimulus';
import { buildHudModel, type HudModel } from '../core/hud/hud-model';
import { createRenderAdapter } from '../adapters/canvas/render.adapter';
import { createAudioAdapter } from '../adapters/audio.adapter';
import { createRepositoryAdapter } from '../adapters/repository.adapter';
import { normalizeSettings } from '../core/settings/normalize';
import { restorePreset, restorePresetForMode } from '../core/settings/presets';
import { selectArenaFrame } from './arena-frame';
import type { AppMode, EyeSide } from '../core/types/clinical';
import type { GaborPhase, RdsPhase, SessionSnapshot, SynopPhase } from '../core/types/runtime';

const FLICKER_FREQUENCY = 0.062831853;
const FLICKER_STEP = 0.0072;
const RDS_NOISE_INTERVAL = 55;
const MILESTONE_STREAK = 12;
const TARGET_LIMIT = 50;

/**
 * Presentation timings of `main:src/ui/hint.ts`. They are hud-only: no clinical
 * value depends on them.
 */
const GAMEPLAY_HINT_KEYS = new Set(['hintBtnStart', 'hintBtnLeft', 'hintBtnRight', 'hintBtnReset']);
const GAMEPLAY_HINT_MS = 1200;
const SYSTEM_HINT_MS = 2000;
const HOVER_HINT_MS = 2500;
const HOVER_DEBOUNCE_MS = 50;
const HOVER_HIDE_MS = 100;
/** The reference keeps the anti-cheat warning on the scoreboard for three seconds. */
const WARNING_MS = 3000;

type AnyEvent = GaborEvent | RdsEvent | SynopEvent;

export interface ArenaElements {
    gabor: HTMLCanvasElement;
    overlay: HTMLCanvasElement;
    overlayCtx: CanvasRenderingContext2D;
}

/**
 * Content of the two legacy dialogs (`main:src/ui/modal.ts`). The reference keeps a
 * single alert node and a single confirm node in the portal layer and rewrites their
 * text on every call; labels travel with the confirmation because the dashboard owns
 * the dictionary.
 */
export interface DialogModel {
    readonly kind: 'alert' | 'confirm';
    readonly title: string;
    readonly text: string;
    readonly yes: string;
    readonly no: string;
}

interface ModeDriver {
    dispatch(event: AnyEvent): void;
    /** Returns the machine to idle even while the runtime is paused (sheet open). */
    abort(): void;
    pause(): void;
    resume(): void;
    dispose(): void;
}

/** Options of the single settings write path (`SessionFacade.updateSettings`). */
export interface SettingsWriteOptions {
    /**
     * Repaint the arena after the tree is stored (default `true`). Only a mode swap
     * opts out: the frame selected before the swap belongs to the outgoing mode.
     */
    readonly repaint?: boolean;
}

export interface SessionFacade {
    mode: Ref<AppMode>;
    snapshot: ComputedRef<SessionSnapshot>;
    /** Level carried by `#container[data-level]` (`main:src/ui/view-controller.ts:161`). */
    containerLevel: ComputedRef<number>;
    hud: ComputedRef<HudModel>;
    settings: Ref<SettingsV2>;
    overlay: ComputedRef<'settings' | 'stats' | 'info' | null>;
    /** Open legacy dialog, `null` when the portal is quiet. */
    dialog: Ref<DialogModel | null>;
    /** `main:showCustomAlert`: a single OK button, no answer. */
    showAlert(title: string, text: string): void;
    /** `main:showCustomConfirm`: resolves with the user's answer. */
    askConfirm(title: string, text: string, yes?: string, no?: string): Promise<boolean>;
    /** Closes the open dialog and hands `value` to the pending confirmation. */
    resolveDialog(value: boolean): void;
    hintKey: Ref<string | null>;
    /** Action hint (`main:src/ui/hint.ts → triggerTemporaryHint`). */
    showHint(key: string): void;
    /** Pointer / keyboard hover hint; `null` starts the 100 ms retreat. */
    hoverHint(key: string | null, immediate?: boolean): void;
    /** Anti-cheat warning of the synoptophore (`#score-text`), null when idle. */
    warning: Ref<string | null>;
    feedback: Ref<'none' | 'success' | 'error'>;
    /** Why the session closed: the award dialog of `main:src/controller/*` reads it. */
    completionReason: Ref<'limit' | 'mastered' | 'timer' | null>;
    timerRemaining: Ref<number>;
    fusionTestActive: Ref<boolean>;
    updateSettings(next: SettingsV2, options?: SettingsWriteOptions): void;
    toggleFusionTest(): void;
    adjustStrongBalance(deltaPercent: number): void;
    attachArena(elements: ArenaElements): void;
    detachArena(): void;
    setMode(mode: AppMode): void;
    primary(): void;
    answer(direction: 'left' | 'right'): void;
    moveTarget(dx: number, dy: number): void;
    beginDrag(): void;
    dragTo(dx: number, dy: number): void;
    endDrag(): void;
    resetTarget(): void;
    togglePause(): void;
    toggleMute(): void;
    /**
     * `main:Store.resetSessionProgress`: clears the live block and rotates its id so
     * the next answer can never land on the patient that was on screen before.
     */
    resetSessionProgress(): void;
    openOverlay(name: 'settings' | 'stats' | 'info'): void;
    closeOverlay(): void;
    resize(): void;
}

let facade: SessionFacade | null = null;

/** Returns the single session facade for the new shell. */
export function useSession(): SessionFacade {
    if (!facade) facade = createFacade();
    return facade;
}

function readInitialMode(settings: SettingsV2): AppMode {
    const requested = new URLSearchParams(globalThis.location?.search ?? '').get('mode');
    if (requested === 'rds' || requested === 'synoptophore' || requested === 'gabor') return requested;
    return settings.system.mode;
}

function createFacade(): SessionFacade {
    const ui = useShellUi();

    /**
     * `main` reads the browser language on first launch (`src/store.ts:421-427`);
     * the stored tree still wins, so an explicit choice is never overridden.
     */
    const settingsRepository = new SettingsRepository(
        createLocalStorageAdapter(),
        resolveLanguage(globalThis.navigator?.language)
    );
    /**
     * `main:src/store.ts:493 → loadSettings` finishes with
     * `applyPresetTemplate(this.state.presetMode)`, but only on its Gabor branch:
     * booting into RDS pins `anaglyph` and the synoptophore keeps the stored tree.
     * Applying the template unconditionally used to clear the 3D flag in memory and
     * in every session saved afterwards.
     */
    const loadedSettings = settingsRepository.load();
    const mode = ref<AppMode>(readInitialMode(loadedSettings));
    const settings = ref<SettingsV2>(restorePresetForMode(loadedSettings, mode.value));

    const audio = createAudioAdapter(() => settings.value);
    const repository = createRepositoryAdapter();
    repository.init({ defaultPatientName: 'Default Patient' });
    repository.migrateLegacyDatabase();
    const arena = shallowRef<ArenaElements | null>(null);

    const paused = ref(false);
    const completed = ref(false);
    const hintKey = ref<string | null>(null);
    const warning = ref<string | null>(null);
    const feedback = ref<'none' | 'success' | 'error'>('none');
    const completionReason = ref<'limit' | 'mastered' | 'timer' | null>(null);
    const timerRemaining = ref(settings.value.gabor.timerLimitMinutes * 60);
    let timerRunning = false;
    let timerEndAt = 0;
    let timerHandle = 0;
    let hintHandle = 0;
    let hoverDebounceHandle = 0;
    let hoverHideHandle = 0;
    let warningHandle = 0;
    /** An action hint owns the bar and ignores `mouseout`, exactly like the reference. */
    let hintActionLocked = false;
    /** Gameplay hints educate once per page load, not once per trial. */
    const gameplayHintsShown = new Set<string>();
    const fusionTest = ref(false);
    let wasPausedBeforeFusion = false;
    let wasPausedBeforeOverlay = false;
    const milestone = ref<'none' | 'mastered' | 'limit'>('none');

    // --- Legacy dialogs ---
    const dialog = ref<DialogModel | null>(null);
    let dialogResolver: ((value: boolean) => void) | null = null;

    // --- Gabor ---
    const gaborPhase = ref<GaborPhase>('idle');
    const gaborScore = ref(0);
    const gaborTotal = ref(0);
    const gaborStreak = ref(0);
    const gaborStaircaseStreak = ref(0);
    const gaborContrast = ref(0.5);
    const gaborLevel = ref(settings.value.gabor.startLevel);
    const gaborHistory = ref<number[]>([]);
    const angleDeg = ref(0);
    const frequency = ref(0.08);
    const sigma = ref(40);
    const aspectRatio = ref(1);
    const offsetX = ref(0);
    const offsetY = ref(0);

    // --- RDS ---
    const rdsPhase = ref<RdsPhase>('idle');
    const rdsScore = ref(0);
    const rdsTotal = ref(0);
    const rdsStreak = ref(0);
    const rdsStaircaseStreak = ref(0);
    const rdsDisparity = ref(settings.value.rds.startDisparity);
    const rdsLevel = ref<number>(levelFromDisparity(settings.value.rds.startDisparity));
    const rdsTargetSide = ref<EyeSide>('left');
    const rdsTargetY = ref(0);
    const rdsDriftX = ref(0);
    const rdsDriftY = ref(0);
    const rdsHistory = ref<number[]>([]);

    // --- Synoptophore ---
    const synopPhase = ref<SynopPhase>('idle');
    const synopScore = ref(0);
    const synopTargetX = ref(0);
    const synopTargetY = ref(0);
    const synopPullStart = ref(0);
    let synopOutcome: 'success' | 'slip' = 'slip';
    let dragStartX = 0;
    let dragStartY = 0;

    let reuseStimulus = false;
    let frameHandle = 0;
    let loopStart = 0;
    let flankerPhase = 0;
    let rdsNoiseAt = 0;
    let driver: ModeDriver | null = null;

    /**
     * Identity of the therapy block being written. `main:Store` kept one `sessionId`
     * per block and rotated it on a reset and on every mode/preset change, so each
     * answer UPSERTs the same record instead of appending a row per attempt.
     */
    let liveSessionId = `session_${browserClock.now()}`;

    function rotateSessionId(): void {
        liveSessionId = `session_${browserClock.now()}`;
    }

    const renderPort = () =>
        createRenderAdapter({
            gaborCanvas: arena.value?.gabor ?? null,
            overlayCanvas: arena.value?.overlay ?? null,
            overlayCtx: arena.value?.overlayCtx ?? null,
            settings: () => settings.value,
        });

    const isStatic = computed(() => settings.value.gabor.static || settings.value.gabor.flicker);
    /** A RAF loop owns the Gabor frame: flicker, or the dynamic crowding flanks. */
    const gaborAnimated = computed(
        () => settings.value.gabor.flicker || (settings.value.gabor.crowding.enabled && settings.value.gabor.crowding.dynamic)
    );
    const flashMs = computed(() => flashDurationMs(settings.value.gabor.flashDuration, gaborLevel.value));
    const synopDistance = computed(() => Math.hypot(synopTargetX.value, synopTargetY.value));

    const activePhase = computed<GaborPhase | RdsPhase | SynopPhase>(() => {
        if (mode.value === 'rds') return rdsPhase.value;
        if (mode.value === 'synoptophore') return synopPhase.value;
        return gaborPhase.value;
    });

    const snapshot = computed<SessionSnapshot>(() => {
        const base = {
            paused: paused.value,
            curtainActive: !fusionTest.value && (activePhase.value === 'idle' || activePhase.value === 'completed'),
            sessionCompleted: completed.value,
            fusionTestActive: fusionTest.value,
        };

        if (mode.value === 'rds') {
            return {
                ...base,
                mode: 'rds',
                phase: rdsPhase.value,
                score: rdsScore.value,
                total: rdsTotal.value,
                streak: rdsStreak.value,
                staircaseStreak: rdsStaircaseStreak.value,
                disparity: rdsDisparity.value,
                level: rdsLevel.value,
                targetSide: rdsTargetSide.value,
                targetY: rdsTargetY.value,
                driftX: rdsDriftX.value,
                driftY: rdsDriftY.value,
                history: rdsHistory.value,
                autoAdvancePending: rdsPhase.value === 'advancing',
            };
        }

        if (mode.value === 'synoptophore') {
            return {
                ...base,
                mode: 'synoptophore',
                phase: synopPhase.value,
                score: synopScore.value,
                targetX: synopTargetX.value,
                targetY: synopTargetY.value,
                pullStartDistance: synopPullStart.value,
                flickerActive: settings.value.synop.flicker,
            };
        }

        return {
            ...base,
            mode: 'gabor',
            phase: gaborPhase.value,
            score: gaborScore.value,
            total: gaborTotal.value,
            streak: gaborStreak.value,
            staircaseStreak: gaborStaircaseStreak.value,
            contrast: gaborContrast.value,
            level: gaborLevel.value,
            history: gaborHistory.value,
            angleDeg: angleDeg.value,
            flashDurationMs: flashMs.value,
            autoAdvancePending: gaborPhase.value === 'advancing',
        };
    });

    /**
     * `main:src/ui/view-controller.ts:161` writes the level on every state update:
     * the RDS level in RDS, the Gabor level everywhere else — including the
     * synoptophore, whose own engine has no level at all. It is a shell attribute,
     * not part of the session snapshot, so it is derived here from the two refs.
     */
    const containerLevel = computed(() => (mode.value === 'rds' ? rdsLevel.value : gaborLevel.value));

    const hud = computed<HudModel>(() => {
        const sessionScore = mode.value === 'rds' ? rdsScore.value : mode.value === 'gabor' ? gaborScore.value : 0;
        const sessionTotal = mode.value === 'rds' ? rdsTotal.value : mode.value === 'gabor' ? gaborTotal.value : 0;

        return buildHudModel({
            mode: mode.value,
            phase: activePhase.value,
            session: {
                score: sessionScore,
                total: sessionTotal,
                sessionCompleted: completed.value,
                paused: paused.value,
            },
            staticStimulus: mode.value === 'gabor' ? isStatic.value : false,
            overlayOpen: ui.overlay !== null,
        });
    });

    function gaborContext(): GaborContext {
        return {
            flashMs: flashMs.value,
            static: isStatic.value,
            autoAdvance: settings.value.gabor.autoAdvance,
            milestone: milestone.value,
        };
    }

    function rdsContext(): RdsContext {
        return { autoAdvance: settings.value.rds.autoAdvance, milestone: milestone.value };
    }

    function synopContext(): SynopContext {
        return { distance: synopDistance.value, pullSpeed: settings.value.synop.pullSpeed };
    }

    /**
     * `dispatch` is refused while the runtime is paused, and the dashboard resets the
     * block with its sheet open (the sheet pauses the shell). Freeze the pause state,
     * let the abort through, and put the runtime back exactly as it was.
     */
    function abortRuntime<S extends string, E extends string, C>(runtime: SessionRuntime<S, E, C>, event: E): void {
        const wasPaused = runtime.isPaused;
        if (wasPaused) runtime.resume();
        runtime.dispatch(event);
        if (wasPaused) runtime.pause();
    }

    function createDriver(next: AppMode): ModeDriver {
        if (next === 'rds') {
            const runtime = new SessionRuntime<RdsPhase, RdsEvent, RdsContext>({
                machine: rdsMachine,
                context: rdsContext,
                clock: browserClock,
                onEffect: handleEffect,
                onTransition: (state, event) => {
                    rdsPhase.value = state;
                    if (state === 'feedback') {
                        drawRds(false, true);
                        stopLoop();
                    } else if (state === 'idle' || state === 'completed') {
                        stopLoop();
                    }
                    if (state === 'completed' && event !== 'RESET') completed.value = true;
                },
            });
            return {
                dispatch: (event) => runtime.dispatch(event as RdsEvent),
                abort: () => abortRuntime(runtime, 'ABORT'),
                pause: () => runtime.pause(),
                resume: () => runtime.resume(),
                dispose: () => runtime.dispose(),
            };
        }

        if (next === 'synoptophore') {
            const runtime = new SessionRuntime<SynopPhase, SynopEvent, SynopContext>({
                machine: synopMachine,
                context: synopContext,
                clock: browserClock,
                onEffect: handleEffect,
                onTransition: (state, event) => {
                    synopPhase.value = state;

                    if (event === 'SLIP') synopOutcome = 'slip';
                    if (event === 'TARGET_REACHED') synopOutcome = 'success';

                    if (state === 'pulling' && event === 'PULL_STEP') {
                        stepTarget();
                    }
                    if (state === 'completed' && event !== 'RESET') {
                        completed.value = true;
                        stopLoop();
                    }                },
            });
            return {
                dispatch: (event) => runtime.dispatch(event as SynopEvent),
                abort: () => abortRuntime(runtime, 'ABORT'),
                pause: () => runtime.pause(),
                resume: () => runtime.resume(),
                dispose: () => runtime.dispose(),
            };
        }

        const runtime = new SessionRuntime<GaborPhase, GaborEvent, GaborContext>({
            machine: gaborMachine,
            context: gaborContext,
            clock: browserClock,
            onEffect: handleEffect,
            onTransition: (state, event) => {
                gaborPhase.value = state;
                if (state === 'completed' && event !== 'RESET') completed.value = true;
                if (state === 'idle' || state === 'completed') stopLoop();
            },
        });
        return {
            dispatch: (event) => runtime.dispatch(event as GaborEvent),
            abort: () => abortRuntime(runtime, 'ABORT'),
            pause: () => runtime.pause(),
            resume: () => runtime.resume(),
            dispose: () => runtime.dispose(),
        };
    }

    function handleEffect(effect: Effect): void {
        switch (effect.type) {
            case 'play':
                audio.play(effect.cue);
                break;
            case 'render':
                if (effect.kind === 'stimulus') renderStimulus();
                else renderIdle();
                break;
            case 'persistSession':
                persistSession();
                break;
            case 'resetSession':
                resetSessionState();
                break;
            case 'completeSession':
                completed.value = true;
                completionReason.value = effect.reason;
                milestone.value = 'none';
                stopTimer();
                break;
            case 'announce':
                if (effect.key === 'synopWarnAlign') showWarning(effect.key);
                else showHint(effect.key);
                break;
        }
    }

    function renderIdle(): void {
        stopLoop();
        if (mode.value === 'rds') {
            renderPort().rds({
                disparity: 0,
                dotSize: settings.value.rds.dotSize,
                density: settings.value.rds.density,
                targetSide: rdsTargetSide.value,
                targetY: rdsTargetY.value,
                driftX: 0,
                driftY: 0,
                floating: false,
                shuffleNoise: true,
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
            drawGaborFrame(gaborContrast.value, 0);
            startGaborLoop();
            return;
        }
        if (mode.value === 'rds') {
            prepareRdsTrial();
            startRdsLoop();
            return;
        }
        drawSynoptophore(1);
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
     * in `onSyncCallback`). `renderPort().resize()` belongs to `resizeArena` only.
     */
    function repaintArenaFrame(): void {
        switch (
            selectArenaFrame({
                mode: mode.value,
                phase: activePhase.value,
                paused: paused.value,
                fusionTest: fusionTest.value,
                gaborAnimated: gaborAnimated.value,
                gaborStatic: isStatic.value,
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
                drawGaborFrame(gaborContrast.value, 0);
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
    function resizeArena(): void {
        renderPort().resize();
        repaintArenaFrame();
    }

    // ================= Gabor =================

    function ensureGaborStimulus(): void {
        if (reuseStimulus) return;
        const stimulus = createGaborStimulus({
            level: gaborLevel.value,
            contrast: gaborContrast.value,
            dynamicLevelDrift: settings.value.gabor.dynamicLevelDrift,
            densityVariance: settings.value.gabor.densityVariance,
            shapeVariance: settings.value.gabor.shapeVariance,
            peripheral: settings.value.gabor.peripheral,
        });
        angleDeg.value = stimulus.angleDeg;
        frequency.value = stimulus.frequency;
        sigma.value = stimulus.sigma;
        aspectRatio.value = stimulus.aspectRatio;
        offsetX.value = stimulus.offsetX;
        offsetY.value = stimulus.offsetY;
    }

    function drawGaborFrame(centralContrast: number, phaseOffset: number): void {
        renderPort().gabor({
            angleDeg: angleDeg.value,
            contrast: centralContrast,
            flankerContrast: gaborContrast.value,
            frequency: frequency.value,
            sigma: sigma.value,
            offsetX: offsetX.value,
            offsetY: offsetY.value,
            flankerPhaseOffset: phaseOffset,
            aspectRatio: aspectRatio.value,
            hideCentral: false,
        });
    }

    function startGaborLoop(): void {
        const gabor = settings.value.gabor;
        const animate = gaborAnimated.value;
        if (!animate || frameHandle !== 0) return;

        loopStart = browserClock.now();
        const tick = (): void => {
            frameHandle = 0;
            if (paused.value || mode.value !== 'gabor') return;

            const elapsed = browserClock.now() - loopStart;
            if (gabor.crowding.enabled && gabor.crowding.dynamic) {
                flankerPhase = (elapsed * FLICKER_STEP) % (2 * Math.PI);
            }
            const central = gabor.flicker ? gaborContrast.value * Math.sin(elapsed * FLICKER_FREQUENCY) : gaborContrast.value;
            drawGaborFrame(central, flankerPhase);

            const visible = gaborPhase.value === 'exposing' || (gaborPhase.value === 'awaiting' && isStatic.value);
            if (visible && !paused.value) frameHandle = requestAnimationFrame(tick);
        };
        frameHandle = requestAnimationFrame(tick);
    }

    // ================= RDS =================

    function prepareRdsTrial(): void {
        renderPort().resize();
        const side: EyeSide = Math.random() < 0.5 ? 'left' : 'right';
        rdsTargetSide.value = side;

        const dotSize = settings.value.rds.dotSize || 4;
        const rows = Math.floor(256 / dotSize);
        const squareSize = Math.floor(rows * 0.375);
        const halfSquare = Math.floor(squareSize / 2);
        const maxOffset = Math.floor(rows / 2) - halfSquare - 2;

        let targetY = 0;
        if (settings.value.rds.randomizeVertical && maxOffset > 0) {
            targetY = Math.floor(Math.random() * (2 * maxOffset + 1)) - maxOffset;
        }
        rdsTargetY.value = targetY;
        rdsDriftX.value = 0;
        rdsDriftY.value = 0;
    }

    function drawRds(shuffleNoise: boolean, hideShape: boolean): void {
        renderPort().rds({
            disparity: rdsDisparity.value,
            dotSize: settings.value.rds.dotSize,
            density: settings.value.rds.density,
            targetSide: rdsTargetSide.value,
            targetY: rdsTargetY.value,
            driftX: rdsDriftX.value,
            driftY: rdsDriftY.value,
            floating: settings.value.rds.floating,
            shuffleNoise,
            hideShape,
        });
    }

    function startRdsLoop(): void {
        stopLoop();
        loopStart = browserClock.now();
        rdsNoiseAt = 0;

        const tick = (): void => {
            frameHandle = 0;
            if (paused.value || mode.value !== 'rds') return;
            if (rdsPhase.value !== 'awaiting') return;

            const now = browserClock.now();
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
                rdsDriftX.value = Math.round(bounce(elapsed, 4800 * coefficient, amplitudeX));
                rdsDriftY.value = Math.round(bounce(elapsed, 7100 * coefficient, amplitudeY));
            }

            const reshuffle = now - rdsNoiseAt >= RDS_NOISE_INTERVAL;
            if (reshuffle) rdsNoiseAt = now;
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
        renderPort().synop({ targetX: synopTargetX.value, targetY: synopTargetY.value, flickerFactor: factor });
    }

    function startSynopLoop(): void {
        stopLoop();
        if (!settings.value.synop.flicker) {
            drawSynoptophore(1);
            return;
        }

        loopStart = browserClock.now();
        const tick = (): void => {
            frameHandle = 0;
            if (paused.value || mode.value !== 'synoptophore') return;
            if (synopPhase.value !== 'aligning' && synopPhase.value !== 'pulling') return;
            const elapsed = browserClock.now() - loopStart;
            drawSynoptophore(Math.sin(elapsed * FLICKER_FREQUENCY));
            frameHandle = requestAnimationFrame(tick);
        };
        frameHandle = requestAnimationFrame(tick);
    }

    function stepTarget(): void {
        const nextX = synopTargetX.value > 0 ? synopTargetX.value - 1 : synopTargetX.value < 0 ? synopTargetX.value + 1 : 0;
        const nextY = synopTargetY.value > 0 ? synopTargetY.value - 1 : synopTargetY.value < 0 ? synopTargetY.value + 1 : 0;
        synopTargetX.value = nextX;
        synopTargetY.value = nextY;
        drawSynoptophore(1);

        if (nextX === 0 && nextY === 0) {
            // Deferred: the runtime is still applying the PULL_STEP effects.
            browserClock.setTimeout(() => driver?.dispatch('TARGET_REACHED'), 0);
        }
    }

    function moveTargetTo(nextX: number, nextY: number): void {
        if (mode.value !== 'synoptophore' || synopPhase.value !== 'aligning' || paused.value) return;
        const lockedX = settings.value.synop.lockHorizontal;
        const lockedY = settings.value.synop.lockVertical;
        synopTargetX.value = lockedX ? 0 : Math.max(-TARGET_LIMIT, Math.min(TARGET_LIMIT, Math.round(nextX)));
        synopTargetY.value = lockedY ? 0 : Math.max(-TARGET_LIMIT, Math.min(TARGET_LIMIT, Math.round(nextY)));
        driver?.dispatch('MOVE');
    }

    // ================= Shared effects =================

    /**
     * Writes the live block. `saveSession` takes ratios and scales them to the stored
     * percentages (`contrast` 1..100, `balance` 10..100) exactly like the CSV import,
     * so the caller must not pre-multiply: passing 23 instead of 0.23 stored 2300.
     */
    function persistSession(): void {
        const protocol = mode.value === 'gabor' ? settings.value.gabor.preset : mode.value;

        if (mode.value === 'rds') {
            repository.saveSession({
                sessionId: liveSessionId,
                protocol: 'rds',
                score: rdsScore.value,
                total: rdsTotal.value,
                level: rdsLevel.value,
                contrast: 0,
                speed: 'adaptive',
                isAnaglyph: settings.value.hardware.anaglyph,
                balance: settings.value.hardware.strongEyeContrastFactor,
                lazyEyeSide: settings.value.hardware.lazyEyeSide,
                rdsDotSize: settings.value.rds.dotSize,
                rdsDensity: settings.value.rds.density,
                rdsDisparity: rdsDisparity.value,
            });
            return;
        }

        if (mode.value === 'synoptophore') {
            repository.saveSession({
                sessionId: liveSessionId,
                protocol: 'synoptophore',
                speed: settings.value.synop.pullSpeed,
                isAnaglyph: settings.value.hardware.anaglyph,
                balance: settings.value.synop.strongEyeContrastFactor,
                lazyEyeSide: settings.value.hardware.lazyEyeSide,
                isFlicker: settings.value.synop.flicker,
                targetX: synopTargetX.value,
                targetY: synopTargetY.value,
                startDistance: synopPullStart.value,
                outcome: synopOutcome,
            });
            return;
        }

        repository.saveSession({
            sessionId: liveSessionId,
            score: gaborScore.value,
            total: gaborTotal.value,
            level: gaborLevel.value,
            contrast: gaborContrast.value,
            protocol,
            speed: settings.value.gabor.flashDuration,
            isAnaglyph: settings.value.hardware.anaglyph,
            balance: settings.value.hardware.strongEyeContrastFactor,
            lazyEyeSide: settings.value.hardware.lazyEyeSide,
            isFlicker: settings.value.gabor.flicker,
            isCrowding: settings.value.gabor.crowding.enabled,
            isPeripheral: settings.value.gabor.peripheral,
            isPermanentCross: settings.value.gabor.permanentCross,
            flankerDistanceCoeff: settings.value.gabor.crowding.flankerDistance,
        });
    }

    /** Clinical fatigue protocol: counts active foveation time, freezes while paused. */
    function startTimerIfNeeded(): void {
        const limit = settings.value.gabor.timerLimitMinutes;
        if (limit <= 0 || timerRunning || completed.value) return;
        if (timerRemaining.value <= 0) timerRemaining.value = limit * 60;
        timerRunning = true;
        timerEndAt = browserClock.now() + timerRemaining.value * 1000;
        scheduleTimerTick();
    }

    function scheduleTimerTick(): void {
        if (timerHandle !== 0) return;
        timerHandle = browserClock.setTimeout(timerTick, 1000);
    }

    function timerTick(): void {
        timerHandle = 0;
        if (!timerRunning) return;

        if (paused.value) {
            timerEndAt += 1000;
            scheduleTimerTick();
            return;
        }

        const remaining = Math.max(0, Math.round((timerEndAt - browserClock.now()) / 1000));
        timerRemaining.value = remaining;

        if (remaining <= 0) {
            stopTimer();
            completed.value = true;
            completionReason.value = 'timer';
            paused.value = true;
            stopLoop();
            driver?.pause();
            renderIdle();
            audio.play('gold');
            return;
        }

        scheduleTimerTick();
    }

    function stopTimer(): void {
        timerRunning = false;
        if (timerHandle !== 0) {
            browserClock.clearTimeout(timerHandle);
            timerHandle = 0;
        }
    }

    // ================= Hint presentation =================

    function clearHintTimers(): void {
        if (hintHandle !== 0) {
            browserClock.clearTimeout(hintHandle);
            hintHandle = 0;
        }
        if (hoverDebounceHandle !== 0) {
            browserClock.clearTimeout(hoverDebounceHandle);
            hoverDebounceHandle = 0;
        }
        if (hoverHideHandle !== 0) {
            browserClock.clearTimeout(hoverHideHandle);
            hoverHideHandle = 0;
        }
    }

    /** Shows `key` for `durationMs`, replacing whatever hint was on screen. */
    function displayHint(key: string, durationMs: number): void {
        if (hintHandle !== 0) browserClock.clearTimeout(hintHandle);
        hintKey.value = key;
        hintHandle = browserClock.setTimeout(() => {
            hintHandle = 0;
            hintActionLocked = false;
            hintKey.value = null;
        }, durationMs);
    }

    /**
     * Action hint: gameplay keys educate once per page load for 1.2 s, systemic
     * keys answer an action for 2 s, and either of them holds the bar until it
     * retires (`mouseout` cannot cut it short).
     */
    function showHint(key: string): void {
        const gameplay = GAMEPLAY_HINT_KEYS.has(key);
        if (gameplay) {
            if (gameplayHintsShown.has(key)) return;
            gameplayHintsShown.add(key);
        }
        clearHintTimers();
        hintActionLocked = true;
        displayHint(key, gameplay ? GAMEPLAY_HINT_MS : SYSTEM_HINT_MS);
    }

    /**
     * Hover hint: silent for gameplay keys, 50 ms debounce on entry, 2.5 s display
     * and a 100 ms retreat once the pointer leaves. `immediate` mirrors keyboard
     * focus, which the reference renders without debounce.
     */
    function hoverHint(key: string | null, immediate = false): void {
        if (key !== null && GAMEPLAY_HINT_KEYS.has(key)) return;
        if (hintActionLocked) return;
        if (hoverHideHandle !== 0) {
            browserClock.clearTimeout(hoverHideHandle);
            hoverHideHandle = 0;
        }

        if (key === null) {
            hoverHideHandle = browserClock.setTimeout(() => {
                hoverHideHandle = 0;
                if (!hintActionLocked) hintKey.value = null;
            }, HOVER_HIDE_MS);
            return;
        }

        if (hoverDebounceHandle !== 0) {
            browserClock.clearTimeout(hoverDebounceHandle);
            hoverDebounceHandle = 0;
        }
        const render = (): void => {
            hoverDebounceHandle = 0;
            if (hintActionLocked) return;
            displayHint(key, HOVER_HINT_MS);
        };
        if (immediate || hintKey.value !== null) render();
        else hoverDebounceHandle = browserClock.setTimeout(render, HOVER_DEBOUNCE_MS);
    }

    /**
     * Anti-cheat warning of the synoptophore (`main:src/controller/synop.ts`): the
     * scoreboard shows the sentence for 3 s on its own timer, independent of the
     * status-bar hint.
     */
    function showWarning(key: string): void {
        if (warningHandle !== 0) browserClock.clearTimeout(warningHandle);
        warning.value = key;
        warningHandle = browserClock.setTimeout(() => {
            warningHandle = 0;
            warning.value = null;
        }, WARNING_MS);
    }

    function pulseFeedback(kind: 'success' | 'error'): void {
        feedback.value = kind;
        browserClock.setTimeout(() => {
            if (feedback.value === kind) feedback.value = 'none';
        }, 360);
    }

    function resetSessionState(): void {
        gaborScore.value = 0;
        gaborTotal.value = 0;
        gaborStreak.value = 0;
        gaborStaircaseStreak.value = 0;
        gaborContrast.value = 0.5;
        gaborLevel.value = settings.value.gabor.startLevel;
        gaborHistory.value = [];

        rdsScore.value = 0;
        rdsTotal.value = 0;
        rdsStreak.value = 0;
        rdsStaircaseStreak.value = 0;
        rdsDisparity.value = settings.value.rds.startDisparity;
        rdsLevel.value = levelFromDisparity(rdsDisparity.value);
        rdsHistory.value = [];

        synopScore.value = 0;
        synopTargetX.value = 0;
        synopTargetY.value = 0;
        synopPullStart.value = 0;

        completed.value = false;
        paused.value = false;
        milestone.value = 'none';
        hintKey.value = null;
        warning.value = null;
        hintActionLocked = false;
        clearHintTimers();
        if (warningHandle !== 0) {
            browserClock.clearTimeout(warningHandle);
            warningHandle = 0;
        }
        feedback.value = 'none';
        completionReason.value = null;
        reuseStimulus = false;
        stopLoop();
        stopTimer();
        timerRemaining.value = settings.value.gabor.timerLimitMinutes * 60;
        rotateSessionId();
    }

    /**
     * `main:Store.resetSessionProgress`: clears the volatile block and rotates its id.
     * The dashboard calls it on every profile swap and every history change, so an
     * answered trial can never be persisted under the patient who just came on
     * screen. The driver is reused — only the machine is forced back to idle.
     *
     * The sheet can be opened from a paused session (`#btn-stats` stays enabled while
     * paused) and `resetSessionState` clears the flag. Preserve it exactly like
     * `setMode` does: otherwise the flag says "running" while the runtime stays
     * paused, the trigger looks active and every dispatch is swallowed.
     */
    function resetSessionProgress(): void {
        const wasPaused = paused.value;
        driver?.abort();
        resetSessionState();
        if (wasPaused) {
            paused.value = true;
            driver?.pause();
        }
        renderIdle();
    }

    function stopLoop(): void {
        if (frameHandle !== 0) {
            cancelAnimationFrame(frameHandle);
            frameHandle = 0;
        }
    }

    function evaluateGaborMilestone(): void {
        const minContrast = minContrastFor(settings.value.gabor.lowContrast);
        if (gaborLevel.value === 5 && gaborContrast.value <= minContrast && gaborStreak.value >= MILESTONE_STREAK) {
            milestone.value = 'mastered';
            return;
        }
        if (settings.value.gabor.sessionLimit > 0 && gaborTotal.value >= settings.value.gabor.sessionLimit) {
            milestone.value = 'limit';
            return;
        }
        milestone.value = 'none';
    }

    function evaluateRdsMilestone(): void {
        if (rdsLevel.value === 5 && rdsDisparity.value === 1 && rdsStreak.value >= MILESTONE_STREAK) {
            milestone.value = 'mastered';
            return;
        }
        if (settings.value.rds.sessionLimit > 0 && rdsTotal.value >= settings.value.rds.sessionLimit) {
            milestone.value = 'limit';
            return;
        }
        milestone.value = 'none';
    }

    // ================= Actions =================

    function answerGabor(direction: 'left' | 'right'): void {
        if (gaborPhase.value !== 'awaiting' && gaborPhase.value !== 'exposing') return;

        const correctSide = angleDeg.value < 0 ? 'left' : 'right';
        const isCorrect = direction === correctSide;
        const previousLevel = gaborLevel.value;

        const result = applyGaborTrial({
            isCorrect,
            level: gaborLevel.value,
            contrast: gaborContrast.value,
            streak: gaborStreak.value,
            staircaseStreak: gaborStaircaseStreak.value,
            history: gaborHistory.value,
            allowStageAdvance: settings.value.gabor.stageAdvance,
            allowLowContrast: settings.value.gabor.lowContrast,
        });

        gaborScore.value += result.scoreDelta;
        gaborTotal.value += 1;
        gaborLevel.value = result.level;
        gaborContrast.value = result.contrast;
        gaborStreak.value = result.streak;
        gaborStaircaseStreak.value = result.staircaseStreak;
        gaborHistory.value = result.history;

        if (gaborLevel.value > previousLevel) audio.play('levelUp');
        else if (gaborLevel.value < previousLevel) audio.play('levelDown');
        else if (isCorrect) audio.play('success', { pan: correctSide === 'left' ? -0.4 : 0.4 });
        else audio.play('error');

        evaluateGaborMilestone();
        driver?.dispatch('ANSWER');
        showHint(direction === 'left' ? 'hintBtnLeft' : 'hintBtnRight');
        pulseFeedback(isCorrect ? 'success' : 'error');
    }

    function answerRds(direction: 'left' | 'right'): void {
        if (rdsPhase.value !== 'awaiting') return;

        const isCorrect = direction === rdsTargetSide.value;
        const previousLevel = rdsLevel.value;

        const result = applyRdsTrial({
            isCorrect,
            disparity: rdsDisparity.value,
            streak: rdsStreak.value,
            staircaseStreak: rdsStaircaseStreak.value,
            history: rdsHistory.value,
        });

        rdsScore.value += result.scoreDelta;
        rdsTotal.value += 1;
        rdsDisparity.value = result.disparity;
        rdsLevel.value = result.level;
        rdsStreak.value = result.streak;
        rdsStaircaseStreak.value = result.staircaseStreak;
        rdsHistory.value = result.history;

        if (rdsLevel.value > previousLevel) audio.play('levelUp');
        else if (rdsLevel.value < previousLevel) audio.play('levelDown');
        else if (isCorrect) audio.play('success', { pan: rdsTargetSide.value === 'left' ? -0.4 : 0.4 });
        else audio.play('error');

        evaluateRdsMilestone();
        driver?.dispatch('ANSWER');
        showHint(direction === 'left' ? 'hintBtnLeft' : 'hintBtnRight');
        pulseFeedback(isCorrect ? 'success' : 'error');
    }

    function answer(direction: 'left' | 'right'): void {
        if (paused.value || completed.value) return;

        if (mode.value === 'synoptophore') {
            if (synopPhase.value === 'aligning') moveTargetTo(synopTargetX.value + (direction === 'left' ? -1 : 1), synopTargetY.value);
            return;
        }

        if (mode.value === 'rds') answerRds(direction);
        else answerGabor(direction);
    }

    function primary(): void {
        if (paused.value) {
            togglePause();
            return;
        }

        if (completed.value) {
            driver?.dispatch('RESET');
            return;
        }

        if (mode.value === 'synoptophore') {
            if (synopPhase.value === 'idle') {
                completed.value = false;
                startTimerIfNeeded();
                showHint('hintBtnStart');
                driver?.dispatch('START');
            } else if (synopPhase.value === 'aligning') {
                synopPullStart.value = synopDistance.value;
                driver?.dispatch('LOCK');
            } else if (synopPhase.value === 'pulling') {
                driver?.dispatch('SLIP');
            }
            return;
        }

        if (mode.value === 'rds') {
            if (rdsPhase.value === 'idle') {
                milestone.value = 'none';
                startTimerIfNeeded();
                showHint('hintBtnStart');
                driver?.dispatch('START');
            }
            return;
        }

        if (gaborPhase.value === 'awaiting') {
            reuseStimulus = true;
            showHint('hintBtnStart');
            driver?.dispatch('ABORT');
            driver?.dispatch('START');
            return;
        }
        if (gaborPhase.value === 'idle') {
            milestone.value = 'none';
            reuseStimulus = false;
            startTimerIfNeeded();
            showHint('hintBtnStart');
            driver?.dispatch('START');
        }
    }

    function moveTarget(dx: number, dy: number): void {
        moveTargetTo(synopTargetX.value + dx, synopTargetY.value + dy);
    }

    /**
     * `main:src/app.ts:477` reset both deviations of the synoptophore and played the
     * descending error cue. The guards are spelled out here as well as in
     * `moveTargetTo`, because a refused move must not sound like a reset.
     */
    function resetTarget(): void {
        if (mode.value !== 'synoptophore' || synopPhase.value !== 'aligning' || paused.value) return;
        moveTargetTo(0, 0);
        audio.play('error');
        showHint('hintBtnReset');
    }

    function beginDrag(): void {
        dragStartX = synopTargetX.value;
        dragStartY = synopTargetY.value;
    }

    function dragTo(dx: number, dy: number): void {
        moveTargetTo(dragStartX + dx, dragStartY + dy);
    }

    function endDrag(): void {
        dragStartX = synopTargetX.value;
        dragStartY = synopTargetY.value;
    }

    function togglePause(): void {
        if (completed.value) return;

        if (paused.value) {
            paused.value = false;
            driver?.resume();
            if (mode.value === 'gabor' && (gaborPhase.value === 'exposing' || (gaborPhase.value === 'awaiting' && isStatic.value))) {
                startGaborLoop();
            }
            if (mode.value === 'rds' && rdsPhase.value === 'awaiting') startRdsLoop();
            showHint('hintBtnResume');
            return;
        }

        if (hud.value.pause.disabled) return;
        paused.value = true;
        stopLoop();
        driver?.pause();
        showHint('hintBtnPause');
    }

    function toggleMute(): void {
        updateSettings({
            ...settings.value,
            system: { ...settings.value.system, muted: !settings.value.system.muted },
        });
        audio.play('uiClick');
        showHint('hintBtnMute');
    }

    /**
     * Single write path for the settings tree: normalize, persist, apply, repaint.
     *
     * The repaint is the reference behaviour (`main:src/controller/settings.ts`
     * called `onSyncCallback()` after every input): a calibration slider is only
     * useful if the card follows it at once, instead of on the next redraw. The one
     * caller that must not paint is `setMode`: it writes in the middle of a mode
     * transition, where the selected frame still belongs to the outgoing mode — it
     * paints the new one itself once the swap has landed.
     */
    function updateSettings(next: SettingsV2, options: SettingsWriteOptions = {}): void {
        const normalized = normalizeSettings(next);
        const enforced: SettingsV2 =
            mode.value === 'rds'
                ? { ...normalized, hardware: { ...normalized.hardware, anaglyph: true } }
                : normalized;

        // `main:Store.updateState` rotates the id when `presetMode` really changes:
        // a new therapy protocol is a new block, never a continuation of the old one.
        if (enforced.gabor.preset !== settings.value.gabor.preset) rotateSessionId();

        settings.value = enforced;
        settingsRepository.save(enforced);
        if (!timerRunning) timerRemaining.value = enforced.gabor.timerLimitMinutes * 60;
        if (options.repaint !== false) repaintArenaFrame();
    }

    function toggleFusionTest(): void {
        if (fusionTest.value) {
            fusionTest.value = false;
            if (!wasPausedBeforeFusion) {
                paused.value = false;
                driver?.resume();
            }
            renderIdle();
            return;
        }

        wasPausedBeforeFusion = paused.value;
        if (!paused.value) {
            paused.value = true;
            driver?.pause();
        }
        stopLoop();
        fusionTest.value = true;
        // The card is what the arena holds now, so ask the same decision point that
        // paints it after a resize instead of drawing it here.
        renderPort().resize();
        repaintArenaFrame();
    }

    /** Drag in the alignment test: vertical movement attenuates the strong eye. */
    function adjustStrongBalance(deltaPercent: number): void {
        const current =
            mode.value === 'synoptophore'
                ? settings.value.synop.strongEyeContrastFactor
                : settings.value.hardware.strongEyeContrastFactor;
        const percent = Math.max(10, Math.min(100, Math.round(current * 100 + deltaPercent)));
        const factor = percent / 100;

        // No repaint of its own: the write path paints the fusion card like every
        // other settings change, so there is one place that decides what is on the
        // arena (`selectArenaFrame`).
        if (mode.value === 'synoptophore') {
            updateSettings({ ...settings.value, synop: { ...settings.value.synop, strongEyeContrastFactor: factor } });
        } else {
            updateSettings({ ...settings.value, hardware: { ...settings.value.hardware, strongEyeContrastFactor: factor } });
        }
    }

    /**
     * `main:src/controller/settings.ts:224 → updatePresetUI` re-applies the active
     * template every time Gabor is (or becomes) the module on screen. RDS forces
     * `anaglyph=true` and the template owns that flag, so without this the round trip
     * leaves the card on `custom`. `custom` is the user's own mode: no write at all.
     */
    function reapplyActivePreset(repaint = true): void {
        const restored = restorePreset(settings.value);
        if (restored !== settings.value) updateSettings(restored, { repaint });
    }

    function setMode(next: AppMode): void {
        if (next === mode.value) {
            // `main` re-applies the template on the tab click even when that tab is
            // already active; the `custom` guard lives inside `restorePreset`.
            // Nothing else paints here, so this write has to.
            if (next === 'gabor') reapplyActivePreset();
            return;
        }

        if (fusionTest.value) {
            fusionTest.value = false;
            wasPausedBeforeFusion = false;
        }

        // `main:Store.updateState('appMode')` only rotates the session id: the open
        // settings sheet keeps the pause it put on the shell. Resetting the session
        // below clears the flag, so remember it and restore it after the swap.
        const wasPaused = paused.value;

        driver?.dispose();
        stopLoop();

        // Mid-transition the selected frame still belongs to the outgoing mode, so the
        // write must not paint; the swap below ends in `renderIdle()` for the new mode.
        if (settings.value.system.mode !== next || (next === 'rds' && !settings.value.hardware.anaglyph)) {
            updateSettings(
                {
                    ...settings.value,
                    system: { ...settings.value.system, mode: next },
                    hardware: next === 'rds' ? { ...settings.value.hardware, anaglyph: true } : settings.value.hardware,
                },
                { repaint: false }
            );
        }

        mode.value = next;
        // After the swap, not before: `updateSettings` pins `anaglyph` while RDS is
        // still the active mode, which would undo the template's `anaglyph=false`.
        if (next === 'gabor') reapplyActivePreset(false);

        resetSessionState();
        driver = createDriver(next);
        if (wasPaused) {
            paused.value = true;
            driver.pause();
        }
        renderIdle();
    }

    /**
     * `main:src/ui/modal.ts → showCustomAlert` and `showCustomConfirm`: the portal
     * has one alert node and one confirm node, so a new dialog replaces whatever was
     * on screen. A confirmation that gets replaced can never be answered and resolves
     * `false`, never leaking a pending promise.
     */
    function showAlert(title: string, text: string): void {
        resolveDialog(false);
        dialog.value = { kind: 'alert', title, text, yes: '', no: '' };
    }

    function askConfirm(title: string, text: string, yes = 'Yes', no = 'Cancel'): Promise<boolean> {
        resolveDialog(false);
        dialog.value = { kind: 'confirm', title, text, yes, no };
        return new Promise<boolean>((resolve) => {
            dialogResolver = resolve;
        });
    }

    function resolveDialog(value: boolean): void {
        const pending = dialogResolver;
        dialogResolver = null;
        dialog.value = null;
        pending?.(value);
    }

    function openOverlay(name: 'settings' | 'stats' | 'info'): void {
        if (ui.overlay === null) {
            wasPausedBeforeOverlay = paused.value;
            if (!paused.value) {
                paused.value = true;
                driver?.pause();
                stopLoop();
            }
        }
        ui.open(name);
    }

    function closeOverlay(): void {
        if (fusionTest.value) toggleFusionTest();
        ui.close();
        if (!wasPausedBeforeOverlay) {
            paused.value = false;
            driver?.resume();
        }
        wasPausedBeforeOverlay = false;
    }

    driver = createDriver(mode.value);
    renderIdle();

    return {
        mode,
        snapshot,
        hud,
        containerLevel,
        settings,
        overlay: computed(() => ui.overlay),
        dialog,
        showAlert,
        askConfirm,
        resolveDialog,
        hintKey,
        showHint,
        hoverHint,
        warning,
        feedback,
        completionReason,
        timerRemaining,
        fusionTestActive: computed(() => fusionTest.value),
        updateSettings,
        toggleFusionTest,
        adjustStrongBalance,
        attachArena(elements) {
            arena.value = elements;
            renderPort().resize();
            renderIdle();
        },
        detachArena() {
            stopLoop();
            arena.value = null;
        },
        setMode,
        primary,
        answer,
        moveTarget,
        beginDrag,
        dragTo,
        endDrag,
        resetTarget,
        togglePause,
        toggleMute,
        resetSessionProgress,
        openOverlay,
        closeOverlay,
        resize: resizeArena,
    };
}








