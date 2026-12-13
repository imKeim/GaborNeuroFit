/**
 * @file gabor-machine.test.ts
 * @description Every transition, guard and invariant of the Gabor trial machine.
 * Effects are asserted as data, never executed.
 */

import { describe, it, expect } from 'vitest';
import { gaborMachine, type GaborContext } from '../core/fsm/gabor.machine';
import { reduce } from '../core/fsm/machine';

const ctx: GaborContext = { flashMs: 200, static: false, autoAdvance: true, milestone: 'none' };

const types = (effects: readonly { type: string }[]) => effects.map((effect) => effect.type);

describe('Gabor machine', () => {
    it('starts with a cue and the 180 ms pre-stimulus delay', () => {
        const result = reduce(gaborMachine, 'idle', 'START', ctx);
        expect(result.state).toBe('cueing');
        expect(result.effects).toEqual([
            { type: 'play', cue: 'cue' },
            { type: 'schedule', delayMs: 180, event: 'CUE_DONE' },
        ]);
    });

    it('blocks a second START while cueing', () => {
        expect(reduce(gaborMachine, 'cueing', 'START', ctx).blocked).toBe(true);
    });

    it('exposes the stimulus for the stage duration and then hides it', () => {
        const exposing = reduce(gaborMachine, 'cueing', 'CUE_DONE', ctx);
        expect(exposing.state).toBe('exposing');
        expect(exposing.effects).toContainEqual({ type: 'schedule', delayMs: 200, event: 'EXPOSURE_DONE' });

        const awaiting = reduce(gaborMachine, 'exposing', 'EXPOSURE_DONE', ctx);
        expect(awaiting.state).toBe('awaiting');
        expect(awaiting.effects).toEqual([{ type: 'render', kind: 'idle', mode: 'gabor' }]);
    });

    it('goes straight to awaiting in static mode without a hide schedule', () => {
        const result = reduce(gaborMachine, 'cueing', 'CUE_DONE', { ...ctx, static: true });
        expect(result.state).toBe('awaiting');
        expect(types(result.effects)).toEqual(['render']);
    });

    it('accepts an answer while awaiting and schedules feedback', () => {
        const result = reduce(gaborMachine, 'awaiting', 'ANSWER', ctx);
        expect(result.state).toBe('feedback');
        expect(result.effects).toContainEqual({ type: 'schedule', delayMs: 300, event: 'FEEDBACK_DONE' });
        expect(result.effects).toContainEqual({ type: 'persistSession' });
    });

    it('accepts an answer during the transient flash, as before', () => {
        const result = reduce(gaborMachine, 'exposing', 'ANSWER', ctx);
        expect(result.state).toBe('feedback');
        expect(result.effects).toContainEqual({ type: 'cancelScheduled' });
        expect(result.effects).toContainEqual({ type: 'render', kind: 'idle', mode: 'gabor' });
    });

    it('ignores an answer before the stimulus exists', () => {
        expect(reduce(gaborMachine, 'cueing', 'ANSWER', ctx).blocked).toBe(true);
        expect(reduce(gaborMachine, 'feedback', 'ANSWER', ctx).blocked).toBe(true);
    });

    it('completes the session on a milestone instead of advancing', () => {
        const mastered = reduce(gaborMachine, 'feedback', 'FEEDBACK_DONE', { ...ctx, milestone: 'mastered' });
        expect(mastered.state).toBe('completed');
        expect(mastered.effects).toContainEqual({ type: 'play', cue: 'gold' });
        expect(mastered.effects).toContainEqual({ type: 'completeSession', reason: 'mastered' });

        const limit = reduce(gaborMachine, 'feedback', 'FEEDBACK_DONE', { ...ctx, milestone: 'limit' });
        expect(limit.effects).toContainEqual({ type: 'play', cue: 'silver' });
        expect(limit.effects).toContainEqual({ type: 'completeSession', reason: 'limit' });
    });

    it('advances after 900 ms only when auto-advance is enabled', () => {
        const advancing = reduce(gaborMachine, 'feedback', 'FEEDBACK_DONE', ctx);
        expect(advancing.state).toBe('advancing');
        expect(advancing.effects).toEqual([{ type: 'schedule', delayMs: 900, event: 'ADVANCE_DONE' }]);

        const idle = reduce(gaborMachine, 'feedback', 'FEEDBACK_DONE', { ...ctx, autoAdvance: false });
        expect(idle.state).toBe('idle');
        expect(idle.effects).toEqual([{ type: 'render', kind: 'idle', mode: 'gabor' }]);
    });

    it('starts a new trial after the advance timer', () => {
        const result = reduce(gaborMachine, 'advancing', 'ADVANCE_DONE', ctx);
        expect(result.state).toBe('cueing');
        expect(result.effects).toContainEqual({ type: 'schedule', delayMs: 180, event: 'CUE_DONE' });
    });

    it('resets a completed session without scheduling a stimulus', () => {
        const result = reduce(gaborMachine, 'completed', 'RESET', ctx);
        expect(result.state).toBe('idle');
        expect(types(result.effects)).toEqual(['cancelScheduled', 'resetSession', 'render']);
        expect(result.effects.some((effect) => effect.type === 'schedule')).toBe(false);
    });

    it('aborts to idle and cancels pending timers from any active phase', () => {
        for (const state of ['cueing', 'exposing', 'awaiting', 'feedback', 'advancing'] as const) {
            const result = reduce(gaborMachine, state, 'ABORT', ctx);
            expect(result.state).toBe('idle');
            expect(result.effects).toContainEqual({ type: 'cancelScheduled' });
        }
    });
});
