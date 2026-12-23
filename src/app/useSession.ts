/**
 * @file useSession.ts
 * @description Composition root of the reactive shell. Owns the settings tree, the
 * session counters and the public facade; the runtimes own their machines in
 * `session/drivers.ts` and every other collaborator is a module under `session/`.
 *
 * The interface never mutates clinical state directly: it calls `primary`, `answer`,
 * `moveTarget` and the system actions below, exactly like a controller would.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useShellUi } from '../ui/stores/ui.store';
import { SettingsRepository, resolveLanguage } from '../core/settings/settings-repository';
import { createLocalStorageAdapter } from '../adapters/storage.local.adapter';
import type { SettingsV2 } from '../core/settings/schema';
import { browserClock } from '../adapters/clock.browser.adapter';
import { flashDurationMs } from '../core/psychometrics/gabor-staircase';
import { levelFromDisparity } from '../core/psychometrics/rds-staircase';
import { buildHudModel, type HudModel } from '../core/hud/hud-model';
import { createAudioAdapter } from '../adapters/audio.adapter';
import { createRepositoryAdapter } from '../adapters/repository.adapter';
import { normalizeSettings } from '../core/settings/normalize';
import { restorePreset, restorePresetForMode } from '../core/settings/presets';
import { sessionGate } from '../core/session/session-gate';
import { createArenaRenderer, type ArenaElements } from './session/arena';
import { shouldShowCurtain } from './arena-curtain';
import { createDialogService, type DialogModel } from './session/dialogs';
import { createHintPresenter } from './session/hints';
import { createSessionJournal } from './session/journal';
import { createSessionMechanics } from './session/mechanics';
import { createMachineDrivers, type MachineDrivers } from './session/drivers';
import type { AppMode, EyeSide } from '../core/types/clinical';
import type { GaborPhase, RdsPhase, SessionSnapshot, SynopPhase } from '../core/types/runtime';

export type { ArenaElements } from './session/arena';

export type { DialogModel } from './session/dialogs';

export type { ModeDriver } from './session/drivers';

/** Options of the single settings write path (`SessionFacade.updateSettings`). */
export interface SettingsWriteOptions {
    /**
     * Repaint the arena after the tree is stored (default `true`). Only a mode swap
     * opts out: the frame selected before the swap belongs to the outgoing mode.
     */
    readonly repaint?: boolean;
    /**
     * The user picked a different protocol card: the therapy block starts over even
     * when the new card is Custom. Manual edits inside a template stay in the current
     * block (the auto-switch to Custom is not a protocol change by itself).
     */
    readonly newBlock?: boolean;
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
    /** Pointer / keyboard hover hint; `null` starts the 100 ms retreat. */
    hoverHint(key: string | null, immediate?: boolean): void;
    /** Touch press holds `key` without a timer; release starts the 2.5 s hover budget. */
    pressHint(key: string): void;
    releaseHint(): void;
    /** Anti-cheat warning of the synoptophore (`#score-text`), null when idle. */
    warning: Ref<string | null>;
    feedback: Ref<'none' | 'success' | 'error'>;
    /** Last answered outcome for the visible scoreboard word; cleared on reset. */
    lastOutcome: Ref<'none' | 'success' | 'error'>;
    /** Why the session closed: the award dialog of `main:src/controller/*` reads it. */
    completionReason: Ref<'limit' | 'mastered' | 'timer' | null>;
    timerRemaining: Ref<number>;
    /** Top-bar Pomodoro capsule: true while the countdown is live. */
    timerActive: Ref<boolean>;
    toggleTimer(): void;
    resetTimer(): void;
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
    /** Short confirmation for dashboard actions; UI feedback, not clinical audio. */
    uiSound(cue: 'click' | 'saved'): void;
    /**
     * `main:Store.resetSessionProgress`: clears the live block and rotates its id so
     * the next answer can never land on the patient that was on screen before.
     */
    resetSessionProgress(): void;
    openOverlay(name: 'settings' | 'stats' | 'info'): void;
    closeOverlay(): void;
    resize(): void;
}

/**
 * The RDS cue ends at 180 ms when the new stereogram appears, but the HUD lock
 * fades over 300 ms. Hold the lock for the combined Gabor level-1 cue + exposure
 * (180 + 240 = 420 ms) so the top-bar buttons finish graying before they unlock.
 */
const RDS_ONSET_LOCK_MS = 420;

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
    /** The Custom Gabor preset's own 3D choice, kept while another mode forces 3D. */
    let customGaborAnaglyph: boolean | null =
        loadedSettings.gabor.preset === 'custom' ? loadedSettings.hardware.anaglyph : null;

    const audio = createAudioAdapter(() => settings.value);
    const repository = createRepositoryAdapter();

    const paused = ref(false);
    const completed = ref(false);
    /** One derived lifecycle gate: every consumer decides from this, not the pair. */
    const gate = computed(() => sessionGate({ completed: completed.value, paused: paused.value }));
    // --- Hint presentation ---
    const hintPresenter = createHintPresenter(browserClock);
    const { hintKey, warning, feedback, lastOutcome, hoverHint, pressHint, releaseHint } = hintPresenter;
    const completionReason = ref<'limit' | 'mastered' | 'timer' | null>(null);
    const fusionTest = ref(false);
    let wasPausedBeforeFusion = false;
    let wasPausedBeforeOverlay = false;
    const milestone = ref<'none' | 'mastered' | 'limit'>('none');

    // --- Legacy dialogs ---
    const { dialog, showAlert, askConfirm, resolveDialog: resolveDialogState } = createDialogService();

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

    // --- Live session journal ---
    const journal = createSessionJournal({
        repository,
        clock: browserClock,
        mode,
        settings,
        gabor: { score: gaborScore, total: gaborTotal, level: gaborLevel, contrast: gaborContrast },
        rds: { score: rdsScore, total: rdsTotal, disparity: rdsDisparity, level: rdsLevel },
        synop: { targetX: synopTargetX, targetY: synopTargetY, pullStart: synopPullStart },
    });
    const { rotateSessionId, setOutcome } = journal;

    /**
     * Available only after `createMachineDrivers()` has run below; the mechanics reach
     * it through a call-time arrow. Never read it during construction.
     */
    let drivers: MachineDrivers;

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
        completed,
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
        // Same per-mode total the HUD reads; the curtain policy only consults it in
        // RDS, where it tells an untouched block from a resting one.
        const sessionTotal = mode.value === 'rds' ? rdsTotal.value : mode.value === 'gabor' ? gaborTotal.value : 0;
        const base = {
            gate: gate.value,
            paused: paused.value,
            curtainActive: shouldShowCurtain({
                mode: mode.value,
                phase: activePhase.value,
                gate: gate.value,
                fusionTest: fusionTest.value,
                total: sessionTotal,
            }),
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

    /**
     * Holds the RDS system-control lock past the 180 ms cue, into the first part
     * of `awaiting`, until the 300 ms gray fade has completed and settled. The
     * timer starts with `cueing` and is dropped as soon as the trial leaves the
     * onset window (answer, reset, mode swap, pause or completion).
     */
    const rdsOnsetLocked = ref(false);
    let rdsOnsetLockTimer = 0;

    function clearRdsOnsetLock(): void {
        if (rdsOnsetLockTimer !== 0) {
            browserClock.clearTimeout(rdsOnsetLockTimer);
            rdsOnsetLockTimer = 0;
        }
        rdsOnsetLocked.value = false;
    }

    watch(
        [mode, rdsPhase, gate],
        ([currentMode, phase, currentGate]) => {
            if (currentMode !== 'rds' || currentGate !== 'running') {
                clearRdsOnsetLock();
                return;
            }
            if (phase === 'cueing') {
                if (!rdsOnsetLocked.value) {
                    rdsOnsetLocked.value = true;
                    rdsOnsetLockTimer = browserClock.setTimeout(() => {
                        rdsOnsetLockTimer = 0;
                        rdsOnsetLocked.value = false;
                    }, RDS_ONSET_LOCK_MS);
                }
                return;
            }
            if (phase === 'awaiting' && rdsOnsetLocked.value) return;
            clearRdsOnsetLock();
        },
        { flush: 'sync' }
    );

    const hud = computed<HudModel>(() => {
        const sessionScore = mode.value === 'rds' ? rdsScore.value : mode.value === 'gabor' ? gaborScore.value : 0;
        const sessionTotal = mode.value === 'rds' ? rdsTotal.value : mode.value === 'gabor' ? gaborTotal.value : 0;

        return buildHudModel({
            mode: mode.value,
            phase: activePhase.value,
            session: {
                score: sessionScore,
                total: sessionTotal,
                gate: gate.value,
            },
            staticStimulus: mode.value === 'gabor' ? isStatic.value : false,
            overlayOpen: ui.overlay !== null,
            rdsOnsetLocked: rdsOnsetLocked.value,
        });
    });

    /**
     * Session mechanics own the timer, the reset and the synoptophore drag. The
     * machine arrives as a getter: it is created after this module, and so is every
     * caller of `resetSessionState` — both edges resolve at call time.
     */
    const mechanics = createSessionMechanics({
        clock: browserClock,
        audio,
        hints: hintPresenter,
        arena: arenaRenderer,
        mode,
        settings,
        paused,
        completed,
        completionReason,
        milestone,
        gabor: {
            phase: gaborPhase,
            score: gaborScore,
            total: gaborTotal,
            streak: gaborStreak,
            staircaseStreak: gaborStaircaseStreak,
            contrast: gaborContrast,
            level: gaborLevel,
            history: gaborHistory,
            angleDeg,
        },
        rds: {
            phase: rdsPhase,
            score: rdsScore,
            total: rdsTotal,
            streak: rdsStreak,
            staircaseStreak: rdsStaircaseStreak,
            disparity: rdsDisparity,
            level: rdsLevel,
            history: rdsHistory,
            targetSide: rdsTargetSide,
        },
        synop: {
            phase: synopPhase,
            score: synopScore,
            targetX: synopTargetX,
            targetY: synopTargetY,
            pullStart: synopPullStart,
        },
        driver: () => drivers.current(),
        synopDistance: () => synopDistance.value,
        isStatic: () => isStatic.value,
        pauseDisabled: () => hud.value.pause.disabled,
        resetSessionId: rotateSessionId,
    });

    /**
     * The drivers own the three runtimes. The mechanics edge is a getter because this
     * module is created after them; the edges below are functions for the same reason,
     * in the other direction.
     */
    drivers = createMachineDrivers({
        clock: browserClock,
        settings,
        milestone,
        completionReason,
        flashMs: () => flashMs.value,
        isStatic: () => isStatic.value,
        synopDistance: () => synopDistance.value,
        gaborPhase,
        rdsPhase,
        synopPhase,
        completed,
        audio,
        arena: arenaRenderer,
        journal,
        hints: hintPresenter,
        resetSessionState: () => mechanics.resetSessionState(),
        stepTarget: () => mechanics.stepTarget(),
        onOutcome: setOutcome,
    });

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
        const presetChanged = enforced.gabor.preset !== settings.value.gabor.preset;
        const blockReset =
            presetChanged &&
            options.repaint !== false &&
            (options.newBlock === true || enforced.gabor.preset !== 'custom');
        if (presetChanged && !blockReset) rotateSessionId();

        const previousStartLevel = settings.value.gabor.startLevel;
        const previousStartDisparity = settings.value.rds.startDisparity;
        const startLevelChanged = enforced.gabor.startLevel !== previousStartLevel;
        const startDisparityChanged = enforced.rds.startDisparity !== previousStartDisparity;
        const wasMidTrial = activePhase.value !== 'idle' && activePhase.value !== 'completed';

        settings.value = enforced;
        settingsRepository.save(enforced);

        // `main:Store.updateState` bound the stage pills to the live stage:
        // `currentLevel` changed at once, and a new starting disparity set both
        // `rdsDisparity` and the derived RDS level. The live refs live here, so the
        // settings write has to carry the new start values into the block.
        if (startLevelChanged) {
            gaborLevel.value = enforced.gabor.startLevel;
        }
        if (startDisparityChanged) {
            rdsDisparity.value = enforced.rds.startDisparity;
            rdsLevel.value = levelFromDisparity(enforced.rds.startDisparity);
        }

        mechanics.syncTimerWithSettings(enforced);

        // A therapy protocol change is a new block: counters, history and stage
        // start over, while the independent Pomodoro timer keeps its remainder.
        // The new block always waits at its idle start screen for an explicit Start.
        if (blockReset) {
            const wasPaused = paused.value;
            // Force the machine back to idle before resetting the state refs; a bare
            // reset would leave the runtime in its old phase and swallow the START.
            mechanics.abortTrial();
            mechanics.resetSessionState();
            arenaRenderer.renderIdle();
            if (wasPaused) {
                paused.value = true;
                drivers.pause();
            }
            return;
        }

        // A stimulus-affecting switch mid-trial drops the old patch at once: the
        // cross/stage/protocol must never look new while the old Gabor patch stays.
        // Counters/history stay (a starting-stage change preserves the block); the
        // next trial waits for an explicit Start instead of running on its own.
        const restartTrial =
            options.repaint !== false &&
            wasMidTrial &&
            ((mode.value === 'gabor' && (presetChanged || startLevelChanged)) ||
                (mode.value === 'rds' && startDisparityChanged));
        if (restartTrial) {
            mechanics.abortTrial();
            return;
        }

        if (options.repaint !== false) arenaRenderer.repaintArenaFrame();
    }

    function toggleFusionTest(): void {
        audio.play('uiClick');
        if (fusionTest.value) {
            fusionTest.value = false;
            if (!wasPausedBeforeFusion) {
                paused.value = false;
                drivers.resume();
            }
            arenaRenderer.renderIdle();
            return;
        }

        wasPausedBeforeFusion = paused.value;
        if (!paused.value) {
            paused.value = true;
            drivers.pause();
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

        const enteringGabor = mode.value !== 'gabor' && next === 'gabor';

        if (mode.value === 'gabor' && next !== 'gabor') {
            // RDS pins 3D in the saved tree; remember the user's own choice for a
            // Custom Gabor preset so merely visiting another mode cannot flip it.
            customGaborAnaglyph = settings.value.gabor.preset === 'custom' ? settings.value.hardware.anaglyph : null;
        }
        const preferredGaborAnaglyph =
            enteringGabor && customGaborAnaglyph !== null ? customGaborAnaglyph : settings.value.hardware.anaglyph;

        if (fusionTest.value) {
            fusionTest.value = false;
            wasPausedBeforeFusion = false;
        }

        // `main:Store.updateState('appMode')` only rotates the session id: the open
        // settings sheet keeps the pause it put on the shell. Resetting the session
        // below clears the flag, so remember it and restore it after the swap.
        const wasPaused = paused.value;

        drivers.dispose();
        arenaRenderer.stopLoop();
        // Swap the reactive mode before the settings write: `updateSettings` pins
        // RDS's 3D only while RDS is the active mode, and the returning Gabor write
        // must be free to restore the Custom preset's own anaglyph value.
        mode.value = next;

        // Mid-transition the selected frame still belongs to the outgoing mode, so the
        // write must not paint; the swap below ends in `renderIdle()` for the new mode.
        const targetHardware =
            next === 'rds'
                ? { ...settings.value.hardware, anaglyph: true }
                : enteringGabor
                  ? { ...settings.value.hardware, anaglyph: preferredGaborAnaglyph }
                  : settings.value.hardware;
        if (
            settings.value.system.mode !== next ||
            (next === 'rds' && !settings.value.hardware.anaglyph) ||
            (enteringGabor && settings.value.hardware.anaglyph !== preferredGaborAnaglyph)
        ) {
            updateSettings(
                {
                    ...settings.value,
                    system: { ...settings.value.system, mode: next },
                    hardware: targetHardware,
                },
                { repaint: false }
            );
        }

        // After the swap: `updateSettings` pins `anaglyph` while RDS is still the
        // active mode, which would undo the template's `anaglyph=false`.
        if (next === 'gabor') reapplyActivePreset(false);

        mechanics.resetSessionState();
        drivers.create(next);
        if (wasPaused) {
            paused.value = true;
            drivers.pause();
        }
        // Switching mode always lands on the new mode's idle start screen; a live
        // trial is dropped and the patient starts the next one explicitly.
        arenaRenderer.renderIdle();
    }

    function openOverlay(name: 'settings' | 'stats' | 'info'): void {
        if (ui.overlay === null) {
            wasPausedBeforeOverlay = paused.value;
            if (!paused.value) {
                paused.value = true;
                drivers.pause();
                arenaRenderer.stopLoop();
            }
        }
        ui.open(name);
        audio.play('uiClick');
    }

    function closeOverlay(): void {
        const wasOpen = ui.overlay !== null;
        const wasFusion = fusionTest.value;
        if (wasFusion) toggleFusionTest();
        ui.close();
        if (wasOpen && !wasFusion) audio.play('uiClick');
        if (!wasPausedBeforeOverlay) {
            paused.value = false;
            drivers.resume();
            // Opening the sheet stopped the arena loop; resuming the machine does not
            // restart it, so the frame would stay frozen under a running-trial label.
            arenaRenderer.resumeLoop();
        }
        wasPausedBeforeOverlay = false;
    }

    drivers.create(mode.value);
    arenaRenderer.renderIdle();

    /**
     * The mechanics are forwarded member by member so the facade keeps its flat
     * shape. `toggleMute` is the one action that takes the root's write path as an
     * argument; everything else is called as is.
     */
    const {
        timerRemaining,
        timerActive,
        primary,
        answer,
        moveTarget,
        beginDrag,
        dragTo,
        endDrag,
        resetTarget,
        togglePause,
        resetSessionProgress,
    } = mechanics;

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
        resolveDialog(value) {
            audio.play('uiClick');
            resolveDialogState(value);
        },
        hintKey,
        hoverHint,
        pressHint,
        releaseHint,
        warning,
        feedback,
        lastOutcome,
        completionReason,
        timerRemaining,
        timerActive,
        toggleTimer() {
            audio.play('timerClick');
            mechanics.toggleTimer();
        },
        resetTimer() {
            audio.play('timerClick');
            mechanics.resetTimer();
        },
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
        toggleMute() {
            mechanics.toggleMute(updateSettings);
        },
        uiSound(cue) {
            audio.play(cue === 'saved' ? 'saved' : 'uiClick');
        },
        resetSessionProgress,
        openOverlay,
        closeOverlay,
        resize: arenaRenderer.resize,
    };
}
