/**
 * @file synop.machine.ts
 * @description Vergence training lifecycle for the digital synoptophore.
 *
 * idle --START--> aligning --LOCK--> pulling --PULL_STEP...--> pulling
 *                                         \--TARGET_REACHED--> completed
 *                                         \--SLIP--> completed
 *
 * Locking is refused at the geometric center: the patient must first show a real
 * deviation. The refusal is an effect, not a silent block, so the interface can
 * display the warning.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { Effect } from './effects';
import { createMachine } from './machine';

export type SynopState = 'idle' | 'aligning' | 'pulling' | 'completed';

export type SynopEvent = 'START' | 'MOVE' | 'LOCK' | 'PULL_STEP' | 'TARGET_REACHED' | 'SLIP' | 'RESET' | 'ABORT';

export interface SynopContext {
    /** Current Euclidean deviation from the center, in virtual pixels. */
    readonly distance: number;
    /** Interval between 1 px pull steps, in milliseconds. */
    readonly pullSpeed: number;
}

/** Locking below this deviation is clinically meaningless. */
export const MIN_LOCK_DISTANCE = 3;

const render = (kind: 'idle' | 'stimulus'): Effect => ({ type: 'render', kind, mode: 'synoptophore' });

const cancelAndIdle: readonly Effect[] = [
    { type: 'cancelScheduled' },
    { type: 'render', kind: 'idle', mode: 'synoptophore' },
];

export const synopMachine = createMachine<SynopState, SynopEvent, SynopContext>({
    initial: 'idle',
    states: {
        idle: {
            START: {
                to: 'aligning',
                effects: () => [
                    { type: 'play', cue: 'cue' },
                    { type: 'render', kind: 'stimulus', mode: 'synoptophore' },
                ],
            },
            RESET: { to: 'idle', effects: () => [{ type: 'resetSession' }, render('idle')] },
            ABORT: { to: 'idle', effects: () => cancelAndIdle },
        },
        aligning: {
            // Moving the target is a coordinate update, not a new trial render: the
            // arena's flicker loop reads targetX/Y every frame, and a static frame is
            // repainted by the mechanics. Emitting `render('stimulus')` here restarted
            // the 10 Hz phase on every drag event.
            MOVE: { to: 'aligning' },
            LOCK: [
                {
                    to: 'aligning',
                    guard: (context) => context.distance < MIN_LOCK_DISTANCE,
                    effects: () => [
                        { type: 'play', cue: 'error' },
                        { type: 'announce', key: 'synopWarnAlign' },
                    ],
                },
                {
                    to: 'pulling',
                    effects: (context) => [
                        { type: 'play', cue: 'cue' },
                        { type: 'schedule', delayMs: context.pullSpeed, event: 'PULL_STEP' },
                    ],
                },
            ],
            ABORT: { to: 'idle', effects: () => cancelAndIdle },
        },
        pulling: {
            PULL_STEP: {
                to: 'pulling',
                effects: (context) => [
                    { type: 'play', cue: 'cue' },
                    { type: 'schedule', delayMs: context.pullSpeed, event: 'PULL_STEP' },
                ],
            },
            TARGET_REACHED: {
                to: 'completed',
                effects: () => [{ type: 'play', cue: 'success' }, { type: 'persistSession' }],
            },
            SLIP: {
                to: 'completed',
                effects: () => [{ type: 'play', cue: 'slip' }, { type: 'persistSession' }],
            },
            ABORT: { to: 'idle', effects: () => cancelAndIdle },
        },
        completed: {
            RESET: {
                to: 'idle',
                effects: () => [{ type: 'cancelScheduled' }, { type: 'resetSession' }, render('idle')],
            },
            ABORT: { to: 'idle', effects: () => cancelAndIdle },
        },
    },
});

