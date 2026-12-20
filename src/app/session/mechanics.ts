/**
 * @file mechanics.ts
 * @description Session mechanics of the shell: the fatigue timer, the block reset,
 * the milestone evaluation, the two answer paths, the primary action and the
 * synoptophore target / drag handlers.
 *
 * The fatigue timer itself lives in `timer.ts`; this module owns only the expiry
 * sequence that follows a close, plus the two drag origins, so each group has
 * exactly one writer.
 * Every counter and clinical parameter it reads belongs to the composition root and
 * arrives as a `Ref`; the machine arrives as a getter and is resolved at call time,
 * because it is created after this module.
 *
 * `stepTarget` / `moveTargetTo` live here on purpose: they dispatch into the driver,
 * and leaving them in the arena would create an `arena → driver` edge. The arena
 * stays driver-free.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { Ref } from 'vue';
import type { ClockPort } from '../../ports/clock.port';
import type { AudioPort } from '../../ports/audio.port';
import type { SettingsV2 } from '../../core/settings/schema';
import type { AppMode, EyeSide } from '../../core/types/clinical';
import type { GaborPhase, RdsPhase, SynopPhase } from '../../core/types/runtime';
import type { GaborEvent } from '../../core/fsm/gabor.machine';
import type { RdsEvent } from '../../core/fsm/rds.machine';
import type { SynopEvent } from '../../core/fsm/synop.machine';
import { applyGaborTrial, minContrastFor } from '../../core/psychometrics/gabor-staircase';
import { applyRdsTrial, levelFromDisparity } from '../../core/psychometrics/rds-staircase';
import { sessionGate, SESSION_CAPABILITIES } from '../../core/session/session-gate';
import type { ArenaRenderer } from './arena';
import type { HintPresenter } from './hints';
import { createSessionTimer } from './timer';

const MILESTONE_STREAK = 12;
const TARGET_LIMIT = 50;

export type SessionEvent = GaborEvent | RdsEvent | SynopEvent;

/** The slice of the mode driver this module drives; the rest stays with the owner. */
export interface MechanicsDriver {
    dispatch(event: SessionEvent): void;
    abort(): void;
    pause(): void;
    resume(): void;
}

export interface MechanicsDeps {
    readonly clock: ClockPort;
    readonly audio: AudioPort;
    readonly hints: HintPresenter;
    readonly arena: ArenaRenderer;
    readonly mode: Ref<AppMode>;
    readonly settings: Ref<SettingsV2>;
    readonly paused: Ref<boolean>;
    readonly completed: Ref<boolean>;
    readonly completionReason: Ref<'limit' | 'mastered' | 'timer' | null>;
    readonly milestone: Ref<'none' | 'mastered' | 'limit'>;
    readonly gabor: {
        phase: Ref<GaborPhase>;
        score: Ref<number>;
        total: Ref<number>;
        streak: Ref<number>;
        staircaseStreak: Ref<number>;
        contrast: Ref<number>;
        level: Ref<number>;
        history: Ref<number[]>;
        angleDeg: Ref<number>;
    };
    readonly rds: {
        phase: Ref<RdsPhase>;
        score: Ref<number>;
        total: Ref<number>;
        streak: Ref<number>;
        staircaseStreak: Ref<number>;
        disparity: Ref<number>;
        level: Ref<number>;
        history: Ref<number[]>;
        targetSide: Ref<EyeSide>;
    };
    readonly synop: {
        phase: Ref<SynopPhase>;
        score: Ref<number>;
        targetX: Ref<number>;
        targetY: Ref<number>;
        pullStart: Ref<number>;
    };
    /** Late-bound: the machine is created after this module (both directions). */
    readonly driver: () => MechanicsDriver | null;
    readonly synopDistance: () => number;
    readonly isStatic: () => boolean;
    /** `hud.pause.disabled` decides whether the pause action may engage. */
    readonly pauseDisabled: () => boolean;
    /** `journal.rotateSessionId`: a reset opens a new therapy block. */
    readonly resetSessionId: () => void;
}

export interface SessionMechanics {
    timerRemaining: Ref<number>;
    timerActive: Ref<boolean>;
    isTimerRunning(): boolean;
    /** Applies a new settings tree to the idle timer (former `updateSettings` line). */
    syncTimerWithSettings(settings: SettingsV2): void;
    startTimerIfNeeded(): void;
    toggleTimer(): void;
    resetTimer(): void;
    resetSessionState(): void;
    /** Aborts the live trial/patch without touching counters; runtime returns to idle. */
    abortTrial(): void;
    resetSessionProgress(): void;
    evaluateGaborMilestone(): void;
    evaluateRdsMilestone(): void;
    answer(direction: 'left' | 'right'): void;
    primary(): void;
    /**
     * Post-completion continuation of the arena click: clears the finished block
     * and immediately starts the first trial of the new one in the same mode.
     */
    continueAfterCompletion(): void;
    moveTarget(dx: number, dy: number): void;
    moveTargetTo(x: number, y: number): void;
    stepTarget(): void;
    resetTarget(): void;
    beginDrag(): void;
    dragTo(dx: number, dy: number): void;
    endDrag(): void;
    togglePause(): void;
    toggleMute(updateSettings: (next: SettingsV2) => void): void;
}

export function createSessionMechanics(deps: MechanicsDeps): SessionMechanics {
    const {
        clock,
        audio,
        hints,
        arena,
        mode,
        settings,
        paused,
        completed,
        completionReason,
        milestone,
        gabor,
        rds,
        synop,
    } = deps;

    let dragStartX = 0;
    let dragStartY = 0;

    /** The one lifecycle gate: every guard below asks this, never the raw pair. */
    const gate = () => sessionGate({ completed: completed.value, paused: paused.value });
    const capabilities = () => SESSION_CAPABILITIES[gate()];

    /**
     * The fatigue timer keeps its locals and tick in `timer.ts`; the close path
     * below belongs here, next to the reset and answer logic it shares the
     * runtime with.
     */
    const timer = createSessionTimer({
        clock,
        settings,
        gate,
        onExpired: () => {
            completed.value = true;
            completionReason.value = 'timer';
            arena.stopLoop();
            deps.driver()?.pause();
            arena.renderIdle();
            // The Pomodoro close rings its own kitchen-timer bell, not the gold award fanfare.
            audio.play('timerEnd');
        },
    });
    const timerRemaining = timer.remaining;
    const timerActive = timer.active;

    // ================= Target =================
    function stepTarget(): void {
        const nextX = synop.targetX.value > 0 ? synop.targetX.value - 1 : synop.targetX.value < 0 ? synop.targetX.value + 1 : 0;
        const nextY = synop.targetY.value > 0 ? synop.targetY.value - 1 : synop.targetY.value < 0 ? synop.targetY.value + 1 : 0;
        synop.targetX.value = nextX;
        synop.targetY.value = nextY;
        arena.syncSynoptophore();

        if (nextX === 0 && nextY === 0) {
            // Deferred: the runtime is still applying the PULL_STEP effects.
            clock.setTimeout(() => deps.driver()?.dispatch('TARGET_REACHED'), 0);
        }
    }

    function moveTargetTo(nextX: number, nextY: number): void {
        if (mode.value !== 'synoptophore' || synop.phase.value !== 'aligning' || !capabilities().target) return;
        const lockedX = settings.value.synop.lockHorizontal;
        const lockedY = settings.value.synop.lockVertical;
        synop.targetX.value = lockedX ? 0 : Math.max(-TARGET_LIMIT, Math.min(TARGET_LIMIT, Math.round(nextX)));
        synop.targetY.value = lockedY ? 0 : Math.max(-TARGET_LIMIT, Math.min(TARGET_LIMIT, Math.round(nextY)));
        deps.driver()?.dispatch('MOVE');
        arena.syncSynoptophore();
    }

    // ================= Reset =================
    function resetSessionState(): void {
        // The phase refs are shared by all three drivers, and each machine starts at
        // `idle`. Left alone, a swap to another modality and back let the snapshot
        // report the old phase while the new machine was idle, so `primary()` found
        // no branch and the Start button went dead until a manual reset.
        gabor.phase.value = 'idle';
        rds.phase.value = 'idle';
        synop.phase.value = 'idle';

        gabor.score.value = 0;
        gabor.total.value = 0;
        gabor.streak.value = 0;
        gabor.staircaseStreak.value = 0;
        gabor.contrast.value = 0.5;
        gabor.level.value = settings.value.gabor.startLevel;
        gabor.history.value = [];

        rds.score.value = 0;
        rds.total.value = 0;
        rds.streak.value = 0;
        rds.staircaseStreak.value = 0;
        rds.disparity.value = settings.value.rds.startDisparity;
        rds.level.value = levelFromDisparity(rds.disparity.value);
        rds.history.value = [];

        synop.score.value = 0;
        synop.targetX.value = 0;
        synop.targetY.value = 0;
        synop.pullStart.value = 0;

        completed.value = false;
        paused.value = false;
        milestone.value = 'none';
        hints.resetHintState();
        completionReason.value = null;
        arena.resetStimulusReuse();
        arena.stopLoop();
        // The Pomodoro capsule is independent of the training block: its own
        // controls, the duration setting and expiry are the only writers.
        // One owner for "the block is cleared": the runtime can never stay paused
        // behind a fresh block. The fatigue timer pauses the runtime without raising
        // the shell flag, so a reset that only trusted the flag left every later
        // dispatch swallowed. Callers that must keep a pause re-apply it themselves.
        deps.driver()?.resume();
        deps.resetSessionId();
    }

    /**
     * Drops the current trial and clears its patch/feedback without zeroing the block's
     * counters. Used when a mid-game settings change re-rolls the stimulus (stage,
     * starting disparity or Gabor protocol): the old patch must never survive with a
     * different cross or protocol, and the next trial is built from the new settings.
     */
    function abortTrial(): void {
        deps.driver()?.abort();
        hints.resetHintState();
        arena.renderIdle();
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
        deps.driver()?.abort();
        resetSessionState();
        if (wasPaused) {
            paused.value = true;
            deps.driver()?.pause();
        }
        arena.renderIdle();
    }

    function evaluateGaborMilestone(): void {
        const minContrast = minContrastFor(settings.value.gabor.lowContrast);
        if (gabor.level.value === 5 && gabor.contrast.value <= minContrast && gabor.streak.value >= MILESTONE_STREAK) {
            milestone.value = 'mastered';
            return;
        }
        if (settings.value.gabor.sessionLimit > 0 && gabor.total.value >= settings.value.gabor.sessionLimit) {
            milestone.value = 'limit';
            return;
        }
        milestone.value = 'none';
    }

    function evaluateRdsMilestone(): void {
        if (rds.level.value === 5 && rds.disparity.value === 1 && rds.streak.value >= MILESTONE_STREAK) {
            milestone.value = 'mastered';
            return;
        }
        if (settings.value.rds.sessionLimit > 0 && rds.total.value >= settings.value.rds.sessionLimit) {
            milestone.value = 'limit';
            return;
        }
        milestone.value = 'none';
    }

    // ================= Actions =================

    function answerGabor(direction: 'left' | 'right'): void {
        if (gabor.phase.value !== 'awaiting' && gabor.phase.value !== 'exposing') return;

        const correctSide = gabor.angleDeg.value < 0 ? 'left' : 'right';
        const isCorrect = direction === correctSide;
        const previousLevel = gabor.level.value;

        const result = applyGaborTrial({
            isCorrect,
            level: gabor.level.value,
            contrast: gabor.contrast.value,
            streak: gabor.streak.value,
            staircaseStreak: gabor.staircaseStreak.value,
            history: gabor.history.value,
            allowStageAdvance: settings.value.gabor.stageAdvance,
            allowLowContrast: settings.value.gabor.lowContrast,
        });

        gabor.score.value += result.scoreDelta;
        gabor.total.value += 1;
        gabor.level.value = result.level;
        gabor.contrast.value = result.contrast;
        gabor.streak.value = result.streak;
        gabor.staircaseStreak.value = result.staircaseStreak;
        gabor.history.value = result.history;

        if (gabor.level.value > previousLevel) audio.play('levelUp');
        else if (gabor.level.value < previousLevel) audio.play('levelDown');
        else if (isCorrect) audio.play('success', { pan: correctSide === 'left' ? -0.4 : 0.4, panTo: 0 });
        else audio.play('error');

        evaluateGaborMilestone();
        // The re-flash keeps the patch only for the trial it re-shows; once answered
        // the next trial must re-roll, or every auto-advanced trial reuses one orientation.
        arena.setReuseStimulus(false);
        deps.driver()?.dispatch('ANSWER');
        hints.showHint(direction === 'left' ? 'hintBtnLeft' : 'hintBtnRight');
        hints.pulseFeedback(isCorrect ? 'success' : 'error');
    }

    function answerRds(direction: 'left' | 'right'): void {
        if (rds.phase.value !== 'awaiting') return;

        const isCorrect = direction === rds.targetSide.value;
        const previousLevel = rds.level.value;

        const result = applyRdsTrial({
            isCorrect,
            disparity: rds.disparity.value,
            streak: rds.streak.value,
            staircaseStreak: rds.staircaseStreak.value,
            history: rds.history.value,
        });

        rds.score.value += result.scoreDelta;
        rds.total.value += 1;
        rds.disparity.value = result.disparity;
        rds.level.value = result.level;
        rds.streak.value = result.streak;
        rds.staircaseStreak.value = result.staircaseStreak;
        rds.history.value = result.history;

        if (rds.level.value > previousLevel) audio.play('levelUp');
        else if (rds.level.value < previousLevel) audio.play('levelDown');
        else if (isCorrect) audio.play('success', { pan: rds.targetSide.value === 'left' ? -0.4 : 0.4, panTo: 0 });
        else audio.play('error');

        evaluateRdsMilestone();
        deps.driver()?.dispatch('ANSWER');
        hints.showHint(direction === 'left' ? 'hintBtnLeft' : 'hintBtnRight');
        hints.pulseFeedback(isCorrect ? 'success' : 'error');
    }

    function answer(direction: 'left' | 'right'): void {
        if (capabilities().answer === false) return;

        if (mode.value === 'synoptophore') {
            if (synop.phase.value === 'aligning') moveTargetTo(synop.targetX.value + (direction === 'left' ? -1 : 1), synop.targetY.value);
            return;
        }

        if (mode.value === 'rds') answerRds(direction);
        else answerGabor(direction);
    }

    /**
     * Clears a finished block (limit, mastery or fatigue timer). The timer closes
     * mid-phase by pausing the runtime, so ABORT (accepted in every state) is used
     * instead of RESET; resetSessionState clears the refs and resumes the runtime.
     */
    function resetCompleted(): void {
        deps.driver()?.abort();
        resetSessionState();
        deps.driver()?.resume();
        arena.renderIdle();
        audio.play('reset');
    }

    function primary(): void {
        switch (capabilities().primary) {
            case 'reset':
                resetCompleted();
                return;
            case 'resume':
                togglePause();
                return;
            case 'proceed':
                break;
        }

        if (mode.value === 'synoptophore') {
            if (synop.phase.value === 'idle') {
                timer.startIfNeeded();
                hints.showHint('hintBtnStart');
                deps.driver()?.dispatch('START');
            } else if (synop.phase.value === 'aligning') {
                synop.pullStart.value = deps.synopDistance();
                deps.driver()?.dispatch('LOCK');
            } else if (synop.phase.value === 'pulling') {
                deps.driver()?.dispatch('SLIP');
            }
            return;
        }

        if (mode.value === 'rds') {
            if (rds.phase.value === 'idle') {
                milestone.value = 'none';
                timer.startIfNeeded();
                hints.showHint('hintBtnStart');
                deps.driver()?.dispatch('START');
            }
            return;
        }

        if (gabor.phase.value === 'awaiting') {
            // A persistent patch (static or 10 Hz flicker) is already on screen until
            // the answer: its Re-Flash trigger is disabled in the HUD, so a surface
            // tap or a global hotkey must not restart the cue behind that disabled state.
            if (settings.value.gabor.static || settings.value.gabor.flicker) return;
            arena.setReuseStimulus(true);
            hints.showHint('hintBtnStart');
            deps.driver()?.dispatch('ABORT');
            deps.driver()?.dispatch('START');
            return;
        }
        if (gabor.phase.value === 'idle') {
            milestone.value = 'none';
            arena.setReuseStimulus(false);
            timer.startIfNeeded();
            hints.showHint('hintBtnStart');
            deps.driver()?.dispatch('START');
        }
    }

    function continueAfterCompletion(): void {
        if (gate() !== 'completed') {
            primary();
            return;
        }
        resetCompleted();
        // The block is now running and idle: primary() starts the first trial of the
        // fresh block, exactly as a second click on the arena would have done.
        primary();
    }

    function moveTarget(dx: number, dy: number): void {
        moveTargetTo(synop.targetX.value + dx, synop.targetY.value + dy);
    }

    /**
     * `main:src/app.ts:477` reset both deviations of the synoptophore and played the
     * descending error cue. The guards are spelled out here as well as in
     * `moveTargetTo`, because a refused move must not sound like a reset.
     */
    function resetTarget(): void {
        if (mode.value !== 'synoptophore' || synop.phase.value !== 'aligning' || !capabilities().target) return;
        moveTargetTo(0, 0);
        audio.play('error');
        hints.showHint('hintBtnReset');
    }

    function beginDrag(): void {
        dragStartX = synop.targetX.value;
        dragStartY = synop.targetY.value;
    }

    function dragTo(dx: number, dy: number): void {
        moveTargetTo(dragStartX + dx, dragStartY + dy);
    }

    function endDrag(): void {
        dragStartX = synop.targetX.value;
        dragStartY = synop.targetY.value;
    }

    // ================= Pause / mute =================

    function togglePause(): void {
        if (gate() === 'completed') return;

        if (paused.value) {
            paused.value = false;
            deps.driver()?.resume();
            // The arena owns the loop: the same call serves a manual pause and a sheet.
            arena.resumeLoop();
            hints.showHint('hintBtnResume');
            audio.play('uiClick');
            return;
        }

        if (deps.pauseDisabled()) return;
        paused.value = true;
        arena.stopLoop();
        deps.driver()?.pause();
        hints.showHint('hintBtnPause');
        audio.play('uiClick');
    }

    /**
     * The write goes through the root's single settings path (normalize, persist,
     * repaint); the tree is never mutated here, or the mute flag would not survive a
     * reload and the calibration card would not repaint.
     */
    function toggleMute(updateSettings: (next: SettingsV2) => void): void {
        updateSettings({
            ...settings.value,
            system: { ...settings.value.system, muted: !settings.value.system.muted },
        });
        audio.play('uiClick');
        hints.showHint('hintBtnMute');
    }

    return {
        timerRemaining,
        timerActive,
        isTimerRunning: timer.isRunning,
        syncTimerWithSettings: timer.syncWithSettings,
        startTimerIfNeeded: timer.startIfNeeded,
        toggleTimer: timer.toggle,
        resetTimer: timer.reset,
        resetSessionState,
        abortTrial,
        resetSessionProgress,
        evaluateGaborMilestone,
        evaluateRdsMilestone,
        answer,
        primary,
        continueAfterCompletion,
        moveTarget,
        moveTargetTo,
        stepTarget,
        resetTarget,
        beginDrag,
        dragTo,
        endDrag,
        togglePause,
        toggleMute,
    };
}
