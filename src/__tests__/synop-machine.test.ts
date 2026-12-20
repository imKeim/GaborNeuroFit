/**
 * @file synop-machine.test.ts
 * @description Vergence lifecycle: alignment, refusal to lock at the center,
 * pull scheduling, slip and genuine session reset.
 */

import { describe, it, expect } from 'vitest';
import { synopMachine, MIN_LOCK_DISTANCE, type SynopContext } from '../core/fsm/synop.machine';
import { reduce } from '../core/fsm/machine';

const ctx: SynopContext = { distance: 12, pullSpeed: 2500 };

describe('Synoptophore machine', () => {
    it('starts alignment and shows the targets', () => {
        const result = reduce(synopMachine, 'idle', 'START', ctx);
        expect(result.state).toBe('aligning');
        expect(result.effects).toContainEqual({ type: 'render', kind: 'stimulus', mode: 'synoptophore' });
    });

    it('moves targets only while aligning', () => {
        expect(reduce(synopMachine, 'aligning', 'MOVE', ctx).state).toBe('aligning');
        expect(reduce(synopMachine, 'idle', 'MOVE', ctx).blocked).toBe(true);
    });

    it('does not re-render the stimulus on MOVE', () => {
        // Coordinates are render inputs owned by the arena; emitting a stimulus
        // render here restarted the 10 Hz flicker loop on every drag event.
        const result = reduce(synopMachine, 'aligning', 'MOVE', ctx);
        expect(result.state).toBe('aligning');
        expect(result.effects).toEqual([]);
    });

    it('refuses to lock at the geometric center with a visible warning', () => {
        const result = reduce(synopMachine, 'aligning', 'LOCK', { ...ctx, distance: MIN_LOCK_DISTANCE - 1 });
        expect(result.state).toBe('aligning');
        expect(result.blocked).toBe(false);
        expect(result.effects).toContainEqual({ type: 'announce', key: 'synopWarnAlign' });
        expect(result.effects).toContainEqual({ type: 'play', cue: 'error' });
        expect(result.effects.some((effect) => effect.type === 'schedule')).toBe(false);
    });

    it('locks with a real deviation and schedules the first pull step', () => {
        const result = reduce(synopMachine, 'aligning', 'LOCK', { ...ctx, distance: MIN_LOCK_DISTANCE });
        expect(result.state).toBe('pulling');
        expect(result.effects).toContainEqual({ type: 'schedule', delayMs: 2500, event: 'PULL_STEP' });
    });

    it('keeps pulling one step at a time', () => {
        const result = reduce(synopMachine, 'pulling', 'PULL_STEP', ctx);
        expect(result.state).toBe('pulling');
        expect(result.effects).toEqual([
            { type: 'play', cue: 'cue' },
            { type: 'schedule', delayMs: 2500, event: 'PULL_STEP' },
        ]);
    });

    it('finishes with success when the targets reach the center', () => {
        const result = reduce(synopMachine, 'pulling', 'TARGET_REACHED', ctx);
        expect(result.state).toBe('completed');
        expect(result.effects).toContainEqual({ type: 'play', cue: 'success' });
        expect(result.effects).toContainEqual({ type: 'persistSession' });
    });

    it('finishes with a slip and persists the attempt', () => {
        const result = reduce(synopMachine, 'pulling', 'SLIP', ctx);
        expect(result.state).toBe('completed');
        expect(result.effects).toContainEqual({ type: 'play', cue: 'slip' });
        expect(result.effects).toContainEqual({ type: 'persistSession' });
    });

    it('resets a completed session to idle', () => {
        const result = reduce(synopMachine, 'completed', 'RESET', ctx);
        expect(result.state).toBe('idle');
        expect(result.effects).toContainEqual({ type: 'resetSession' });
    });

    it('rejects lock outside alignment', () => {
        expect(reduce(synopMachine, 'idle', 'LOCK', ctx).blocked).toBe(true);
        expect(reduce(synopMachine, 'pulling', 'LOCK', ctx).blocked).toBe(true);
    });
});

