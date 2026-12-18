/**
 * @file gabor.machine.ts
 * @description Trial lifecycle for Gabor orientation training.
 *
 * idle --START--> cueing --180ms--> (static ? awaiting : exposing)
 * exposing --flashMs--> awaiting --ANSWER--> feedback --300ms--> completed | advancing | idle
 * advancing --900ms--> cueing
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { Effect } from './effects';
import { createMachine } from './machine';

export type GaborState = 'idle' | 'cueing' | 'exposing' | 'awaiting' | 'feedback' | 'advancing' | 'completed';

export type GaborEvent =
    | 'START'
    | 'CUE_DONE'
    | 'EXPOSURE_DONE'
    | 'ANSWER'
    | 'FEEDBACK_DONE'
    | 'ADVANCE_DONE'
    | 'RESET'
    | 'ABORT';

export type GaborMilestone = 'none' | 'mastered' | 'limit';

export interface GaborContext {
    /** Exposure duration of the current stage, in milliseconds. */
    readonly flashMs: number;
    /** The stimulus stays visible until the answer arrives. */
    readonly static: boolean;
    /** Advance to the next trial automatically after feedback. */
    readonly autoAdvance: boolean;
    /** Milestone reached by the answered trial. */
    readonly milestone: GaborMilestone;
}

const render = (kind: 'idle' | 'stimulus'): Effect => ({ type: 'render', kind, mode: 'gabor' });

const cancelAndIdle: readonly Effect[] = [
    { type: 'cancelScheduled' },
    { type: 'render', kind: 'idle', mode: 'gabor' },
];

export const gaborMachine = createMachine<GaborState, GaborEvent, GaborContext>({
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
            CUE_DONE: [
                {
                    to: 'awaiting',
                    guard: (context) => context.static,
                    effects: () => [render('stimulus')],
                },
                {
                    to: 'exposing',
                    effects: (context) => [
                        render('stimulus'),
                        { type: 'schedule', delayMs: context.flashMs, event: 'EXPOSURE_DONE' },
                    ],
                },
            ],
            ABORT: { to: 'idle', effects: () => cancelAndIdle },
        },
        exposing: {
            EXPOSURE_DONE: { to: 'awaiting', effects: () => [render('idle')] },
            ANSWER: {
                to: 'feedback',
                effects: () => [
                    { type: 'cancelScheduled' },
                    render('idle'),
                    { type: 'schedule', delayMs: 300, event: 'FEEDBACK_DONE' },
                    { type: 'persistSession' },
                ],
            },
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
