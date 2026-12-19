/**
 * @file drivers.ts
 * @description Machine drivers of the shell: one runtime per modality, the
 * transition observers and the single adaptation of machine effects to the audio,
 * render, persistence and hint ports.
 *
 * The module owns the live driver handle, so a mode swap has exactly one writer and
 * `useSession` never touches a runtime again. Every collaborator is a finished
 * module here; the edges that point back — `resetSessionState` /
 * `stepTarget` from the mechanics, `onOutcome` from the journal — arrive as
 * functions and are resolved at call time, so the runtime is never handed a
 * half-built dependency and `mechanics → drivers` stays a getter, not a cycle.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { Ref } from 'vue';
import type { AudioPort } from '../../ports/audio.port';
import type { ClockPort } from '../../ports/clock.port';
import type { SettingsV2 } from '../../core/settings/schema';
import type { AppMode } from '../../core/types/clinical';
import type { GaborPhase, RdsPhase, SynopPhase } from '../../core/types/runtime';
import { gaborMachine, type GaborContext, type GaborEvent } from '../../core/fsm/gabor.machine';
import { rdsMachine, type RdsContext, type RdsEvent } from '../../core/fsm/rds.machine';
import { synopMachine, type SynopContext, type SynopEvent } from '../../core/fsm/synop.machine';
import { SessionRuntime } from '../../core/session/session-runtime';
import type { Effect } from '../../core/fsm/effects';
import type { ArenaRenderer } from './arena';
import type { HintPresenter } from './hints';
import type { SessionJournal } from './journal';

type AnyEvent = GaborEvent | RdsEvent | SynopEvent;

export interface ModeDriver {
    dispatch(event: AnyEvent): void;
    /** Returns the machine to idle even while the runtime is paused (sheet open). */
    abort(): void;
    pause(): void;
    resume(): void;
    dispose(): void;
}

export interface DriverDeps {
    /** The composition root owns the clock; the runtimes never reach for a global one. */
    readonly clock: ClockPort;
    readonly settings: Ref<SettingsV2>;
    readonly milestone: Ref<'none' | 'mastered' | 'limit'>;
    /** `completeSession` carries the reason the block closed. */
    readonly completionReason: Ref<'limit' | 'mastered' | 'timer' | null>;
    /** Derived in the root: the exposure clock of the Gabor machine context. */
    readonly flashMs: () => number;
    /** Derived in the root: the stimulus does not move. */
    readonly isStatic: () => boolean;
    readonly synopDistance: () => number;
    readonly gaborPhase: Ref<GaborPhase>;
    readonly rdsPhase: Ref<RdsPhase>;
    readonly synopPhase: Ref<SynopPhase>;
    readonly completed: Ref<boolean>;
    readonly audio: AudioPort;
    readonly arena: ArenaRenderer;
    readonly journal: SessionJournal;
    readonly hints: HintPresenter;
    /** Late-bound: the mechanics are created alongside this module. */
    readonly resetSessionState: () => void;
    /** Late-bound: the synoptophore transition pulls the target one step in. */
    readonly stepTarget: () => void;
    /** Late-bound: the journal records the synoptophore verdict. */
    readonly onOutcome: (outcome: 'success' | 'slip') => void;
}

export interface MachineDrivers {
    current(): ModeDriver | null;
    create(next: AppMode): ModeDriver;
    dispose(): void;
    abort(): void;
    pause(): void;
    resume(): void;
    dispatch(event: AnyEvent): void;
    handleEffect(effect: Effect): void;
}

export function createMachineDrivers(deps: DriverDeps): MachineDrivers {
    const { settings, milestone, completionReason, gaborPhase, rdsPhase, synopPhase, completed } = deps;
    const { audio, arena, journal, hints } = deps;

    let driver: ModeDriver | null = null;

    function gaborContext(): GaborContext {
        return {
            flashMs: deps.flashMs(),
            static: deps.isStatic(),
            autoAdvance: settings.value.gabor.autoAdvance,
            milestone: milestone.value,
        };
    }

    function rdsContext(): RdsContext {
        return { autoAdvance: settings.value.rds.autoAdvance, milestone: milestone.value };
    }

    function synopContext(): SynopContext {
        return { distance: deps.synopDistance(), pullSpeed: settings.value.synop.pullSpeed };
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
                clock: deps.clock,
                onEffect: handleEffect,
                onTransition: (state, event) => {
                    rdsPhase.value = state;
                    if (state === 'feedback') {
                        // The same dots stay; only the hidden shape melts away.
                        arena.dissolveRdsShape();
                    } else if (state === 'idle' || state === 'completed') {
                        arena.stopLoop();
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
                clock: deps.clock,
                onEffect: handleEffect,
                onTransition: (state, event) => {
                    synopPhase.value = state;

                    if (event === 'SLIP') deps.onOutcome('slip');
                    if (event === 'TARGET_REACHED') deps.onOutcome('success');

                    if (state === 'pulling' && event === 'PULL_STEP') {
                        deps.stepTarget();
                    }
                    if (state === 'completed' && event !== 'RESET') {
                        completed.value = true;
                        arena.stopLoop();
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
            clock: deps.clock,
            onEffect: handleEffect,
            onTransition: (state, event) => {
                gaborPhase.value = state;
                if (state === 'completed' && event !== 'RESET') completed.value = true;
                if (state === 'idle' || state === 'completed') arena.stopLoop();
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
                if (effect.kind === 'stimulus') arena.renderStimulus();
                else arena.renderIdle();
                break;
            case 'persistSession':
                journal.persistSession();
                break;
            case 'resetSession':
                deps.resetSessionState();
                break;
            case 'completeSession':
                completed.value = true;
                completionReason.value = effect.reason;
                milestone.value = 'none';
                // The Pomodoro timer is independent of the block: a daily limit or
                // mastery closes the exercise, not the focus session.
                break;
            case 'announce':
                if (effect.key === 'synopWarnAlign') hints.showWarning(effect.key);
                else hints.showHint(effect.key);
                break;
        }
    }

    function create(next: AppMode): ModeDriver {
        driver = createDriver(next);
        return driver;
    }

    function current(): ModeDriver | null {
        return driver;
    }

    /**
     * Stops the current runtime. The handle deliberately stays assigned: `setMode` disposes
     * it and then replaces it via `create`; the reset path aborts or pauses the same runtime
     * through it and never disposes it here — never null it here.
     */
    function dispose(): void {
        driver?.dispose();
    }

    return {
        current,
        create,
        dispose,
        abort: () => driver?.abort(),
        pause: () => driver?.pause(),
        resume: () => driver?.resume(),
        dispatch: (event) => driver?.dispatch(event),
        handleEffect,
    };
}
