/**
 * @file rds-machine.test.ts
 * @description Stereogram lifecycle: input only while awaiting, reset semantics,
 * milestone completion and the single auto-advance timer.
 */

import { describe, it, expect } from 'vitest';
import { rdsMachine, type RdsContext } from '../core/fsm/rds.machine';
import { reduce } from '../core/fsm/machine';

const ctx: RdsContext = { autoAdvance: true, milestone: 'none' };

describe('RDS machine', () => {
    it('cues, then shows the stereogram and accepts input', () => {
        const cueing = reduce(rdsMachine, 'idle', 'START', ctx);
        expect(cueing.state).toBe('cueing');
        expect(cueing.effects).toContainEqual({ type: 'schedule', delayMs: 180, event: 'CUE_DONE' });

        const awaiting = reduce(rdsMachine, 'cueing', 'CUE_DONE', ctx);
        expect(awaiting.state).toBe('awaiting');
        expect(awaiting.effects).toEqual([{ type: 'render', kind: 'stimulus', mode: 'rds' }]);
    });

    it('accepts answers only while awaiting', () => {
        expect(reduce(rdsMachine, 'awaiting', 'ANSWER', ctx).state).toBe('feedback');
        expect(reduce(rdsMachine, 'cueing', 'ANSWER', ctx).blocked).toBe(true);
        expect(reduce(rdsMachine, 'feedback', 'ANSWER', ctx).blocked).toBe(true);
    });

    it('completes on a milestone and plays the matching award', () => {
        const result = reduce(rdsMachine, 'feedback', 'FEEDBACK_DONE', { ...ctx, milestone: 'limit' });
        expect(result.state).toBe('completed');
        expect(result.effects).toContainEqual({ type: 'play', cue: 'silver' });
        expect(result.effects).toContainEqual({ type: 'completeSession', reason: 'limit' });
    });

    it('advances automatically or returns to idle', () => {
        expect(reduce(rdsMachine, 'feedback', 'FEEDBACK_DONE', ctx).state).toBe('advancing');
        expect(reduce(rdsMachine, 'feedback', 'FEEDBACK_DONE', { ...ctx, autoAdvance: false }).state).toBe('idle');
    });

    it('starts a new trial after the advance timer', () => {
        const result = reduce(rdsMachine, 'advancing', 'ADVANCE_DONE', ctx);
        expect(result.state).toBe('cueing');
        expect(result.effects).toContainEqual({ type: 'schedule', delayMs: 180, event: 'CUE_DONE' });
    });

    it('resets a completed session instead of starting a stereogram', () => {
        const result = reduce(rdsMachine, 'completed', 'RESET', ctx);
        expect(result.state).toBe('idle');
        expect(result.effects).toContainEqual({ type: 'resetSession' });
        expect(result.effects.some((effect) => effect.type === 'schedule')).toBe(false);
    });

    it('cannot start a new trial while one is running', () => {
        expect(reduce(rdsMachine, 'advancing', 'START', ctx).blocked).toBe(true);
        expect(reduce(rdsMachine, 'awaiting', 'START', ctx).blocked).toBe(true);
    });
});
