/**
 * @file rds.machine.ts
 * @description Stereogram trial lifecycle.
 *
 * idle --START--> cueing --180ms--> awaiting --ANSWER--> feedback --300ms--> completed | advancing | idle
 * advancing --900ms--> cueing
 *
 * The hidden target is drawn when the cue completes, exactly when input becomes
 * accepted, so there is no separate exposure phase to get out of sync.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { Effect } from './effects';
import { createMachine } from './machine';

export type RdsState = 'idle' | 'cueing' | 'awaiting' | 'feedback' | 'advancing' | 'completed';

export type RdsEvent =
    | 'START'
    | 'CUE_DONE'
    | 'ANSWER'
    | 'FEEDBACK_DONE'
    | 'ADVANCE_DONE'
    | 'RESET'
    | 'ABORT';

export type RdsMilestone = 'none' | 'mastered' | 'limit';

export interface RdsContext {
    readonly autoAdvance: boolean;
    readonly milestone: RdsMilestone;
}

const render = (kind: 'idle' | 'stimulus'): Effect => ({ type: 'render', kind, mode: 'rds' });

const cancelAndIdle: readonly Effect[] = [
    { type: 'cancelScheduled' },
    { type: 'render', kind: 'idle', mode: 'rds' },
];

export const rdsMachine = createMachine<RdsState, RdsEvent, RdsContext>({
    initial: 'idle',
    states: {
        idle: {
            START: {
                to: 'cueing',
                effects: () => [
                    { type: 'play', cue: 'cue' },
                    { type: 'schedule', delayMs: 180, event: 'CUE_DONE' },
                ],
            },
            ABORT: { to: 'idle', effects: () => cancelAndIdle },
        },
        cueing: {
            CUE_DONE: { to: 'awaiting', effects: () => [render('stimulus')] },
            ABORT: { to: 'idle', effects: () => cancelAndIdle },
        },
        awaiting: {
            ANSWER: {
                to: 'feedback',
                effects: () => [
                    { type: 'schedule', delayMs: 300, event: 'FEEDBACK_DONE' },
                    { type: 'persistSession' },
                ],
            },
            ABORT: { to: 'idle', effects: () => cancelAndIdle },
        },
        feedback: {
            FEEDBACK_DONE: [
                {
                    to: 'completed',
                    guard: (context) => context.milestone !== 'none',
                    effects: (context) => [
                        { type: 'play', cue: context.milestone === 'mastered' ? 'gold' : 'silver' },
                        {
                            type: 'completeSession',
                            reason: context.milestone === 'mastered' ? 'mastered' : 'limit',
                        },
                        render('idle'),
                    ],
                },
                {
                    to: 'advancing',
                    guard: (context) => context.autoAdvance,
                    effects: () => [{ type: 'schedule', delayMs: 900, event: 'ADVANCE_DONE' }],
                },
                { to: 'idle', effects: () => [render('idle')] },
            ],
            ABORT: { to: 'idle', effects: () => cancelAndIdle },
        },
        advancing: {
            ADVANCE_DONE: {
                to: 'cueing',
                effects: () => [
                    { type: 'play', cue: 'cue' },
                    { type: 'schedule', delayMs: 180, event: 'CUE_DONE' },
                ],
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
