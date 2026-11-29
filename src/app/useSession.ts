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

import { computed, ref, type ComputedRef, type Ref } from 'vue';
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
import { buildHudModel, type HudModel } from '../core/hud/hud-model';
import { createAudioAdapter } from '../adapters/audio.adapter';
import { createRepositoryAdapter } from '../adapters/repository.adapter';
import { normalizeSettings } from '../core/settings/normalize';
import { restorePreset, restorePresetForMode } from '../core/settings/presets';
import { createArenaRenderer, type ArenaElements } from './session/arena';
import { createDialogService, type DialogModel } from './session/dialogs';
import { createHintPresenter } from './session/hints';
import { createSessionJournal } from './session/journal';
import type { AppMode, EyeSide } from '../core/types/clinical';
import type { GaborPhase, RdsPhase, SessionSnapshot, SynopPhase } from '../core/types/runtime';

const MILESTONE_STREAK = 12;
const TARGET_LIMIT = 50;

type AnyEvent = GaborEvent | RdsEvent | SynopEvent;

export type { ArenaElements } from './session/arena';

export type { DialogModel } from './session/dialogs';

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

    const paused = ref(false);
    const completed = ref(false);
    // --- Hint presentation ---
    const { hintKey, warning, feedback, showHint, hoverHint, showWarning, pulseFeedback, resetHintState } =
        createHintPresenter(browserClock);
    const completionReason = ref<'limit' | 'mastered' | 'timer' | null>(null);
    const timerRemaining = ref(settings.value.gabor.timerLimitMinutes * 60);
    let timerRunning = false;
    let timerEndAt = 0;
    let timerHandle = 0;
    const fusionTest = ref(false);
    let wasPausedBeforeFusion = false;
    let wasPausedBeforeOverlay = false;
    const milestone = ref<'none' | 'mastered' | 'limit'>('none');

    // --- Legacy dialogs ---
    const { dialog, showAlert, askConfirm, resolveDialog } = createDialogService();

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
    let dragStartX = 0;
    let dragStartY = 0;

    // --- Live session journal ---
    const { persistSession, rotateSessionId, setOutcome } = createSessionJournal({
        repository,
        clock: browserClock,
        mode,
        settings,
        gabor: { score: gaborScore, total: gaborTotal, level: gaborLevel, contrast: gaborContrast },
        rds: { score: rdsScore, total: rdsTotal, disparity: rdsDisparity, level: rdsLevel },
        synop: { targetX: synopTargetX, targetY: synopTargetY, pullStart: synopPullStart },
    });

    let driver: ModeDriver | null = null;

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

    /**
     * The arena owns its canvases, its stimulus seed and the single animation-frame
     * handle. Everything it reads from the session arrives as a `Ref` or as a getter,
     * so the clinical state never leaves the root.
     */
    const arenaRenderer = createArenaRenderer({
        clock: browserClock,
        settings,
        mode,
        paused,
        fusionTest,
        phase: () => activePhase.value,
        isStatic: () => isStatic.value,
        gaborAnimated: () => gaborAnimated.value,
        gabor: {
            phase: gaborPhase,
            level: gaborLevel,
            contrast: gaborContrast,
            angleDeg,
            frequency,
            sigma,
            aspectRatio,
            offsetX,
            offsetY,
        },
        rds: {
            phase: rdsPhase,
            disparity: rdsDisparity,
            targetSide: rdsTargetSide,
            targetY: rdsTargetY,
            driftX: rdsDriftX,
            driftY: rdsDriftY,
        },
        synop: { phase: synopPhase, targetX: synopTargetX, targetY: synopTargetY },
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
                        arenaRenderer.drawRds(false, true);
                        arenaRenderer.stopLoop();
                    } else if (state === 'idle' || state === 'completed') {
                        arenaRenderer.stopLoop();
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

                    if (event === 'SLIP') setOutcome('slip');
                    if (event === 'TARGET_REACHED') setOutcome('success');

                    if (state === 'pulling' && event === 'PULL_STEP') {
                        stepTarget();
                    }
                    if (state === 'completed' && event !== 'RESET') {
                        completed.value = true;
                        arenaRenderer.stopLoop();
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
                if (state === 'idle' || state === 'completed') arenaRenderer.stopLoop();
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
                if (effect.kind === 'stimulus') arenaRenderer.renderStimulus();
                else arenaRenderer.renderIdle();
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

    // ================= Synoptophore =================
    function stepTarget(): void {
        const nextX = synopTargetX.value > 0 ? synopTargetX.value - 1 : synopTargetX.value < 0 ? synopTargetX.value + 1 : 0;
        const nextY = synopTargetY.value > 0 ? synopTargetY.value - 1 : synopTargetY.value < 0 ? synopTargetY.value + 1 : 0;
        synopTargetX.value = nextX;
        synopTargetY.value = nextY;
        arenaRenderer.drawSynoptophore(1);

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
            arenaRenderer.stopLoop();
            driver?.pause();
            arenaRenderer.renderIdle();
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
        resetHintState();
        completionReason.value = null;
        arenaRenderer.resetStimulusReuse();
        arenaRenderer.stopLoop();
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
        arenaRenderer.renderIdle();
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
            arenaRenderer.setReuseStimulus(true);
            showHint('hintBtnStart');
            driver?.dispatch('ABORT');
            driver?.dispatch('START');
            return;
        }
        if (gaborPhase.value === 'idle') {
            milestone.value = 'none';
            arenaRenderer.setReuseStimulus(false);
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
                arenaRenderer.startGaborLoop();
            }
            if (mode.value === 'rds' && rdsPhase.value === 'awaiting') arenaRenderer.startRdsLoop();
            showHint('hintBtnResume');
            return;
        }

        if (hud.value.pause.disabled) return;
        paused.value = true;
        arenaRenderer.stopLoop();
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
        if (options.repaint !== false) arenaRenderer.repaintArenaFrame();
    }

    function toggleFusionTest(): void {
        if (fusionTest.value) {
            fusionTest.value = false;
            if (!wasPausedBeforeFusion) {
                paused.value = false;
                driver?.resume();
            }
            arenaRenderer.renderIdle();
            return;
        }

        wasPausedBeforeFusion = paused.value;
        if (!paused.value) {
            paused.value = true;
            driver?.pause();
        }
        arenaRenderer.stopLoop();
        fusionTest.value = true;
        // The card is what the arena holds now, so ask the same decision point that
        // paints it after a resize instead of drawing it here.
        arenaRenderer.resize();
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
        arenaRenderer.stopLoop();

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
        arenaRenderer.renderIdle();
    }

    function openOverlay(name: 'settings' | 'stats' | 'info'): void {
        if (ui.overlay === null) {
            wasPausedBeforeOverlay = paused.value;
            if (!paused.value) {
                paused.value = true;
                driver?.pause();
                arenaRenderer.stopLoop();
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
    arenaRenderer.renderIdle();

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
            arenaRenderer.attach(elements);
        },
        detachArena() {
            arenaRenderer.detach();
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
        resize: arenaRenderer.resize,
    };
}








