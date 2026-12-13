/**
 * @file arena-curtain.test.ts
 * @description The full shutter matrix. The only exclusion is the RDS resting frame
 * between two manual trials of a running block: everything else keeps the shutter it
 * has always had.
 */

import { describe, it, expect } from 'vitest';
import { shouldShowCurtain, type CurtainInput } from '../app/arena-curtain';

/** Builds one row of the matrix; every field defaults to the untouched Gabor idle. */
function row(overrides: Partial<CurtainInput>): boolean {
    return shouldShowCurtain({
        mode: 'gabor',
        phase: 'idle',
        gate: 'running',
        fusionTest: false,
        total: 0,
        ...overrides,
    });
}

describe('arena curtain', () => {
    describe('Gabor', () => {
        it('covers the untried idle arena', () => {
            expect(row({ mode: 'gabor', phase: 'idle', total: 0 })).toBe(true);
        });

        it('keeps covering the idle arena after trials', () => {
            // The exception is RDS-only: a Gabor resting frame is empty.
            expect(row({ mode: 'gabor', phase: 'idle', total: 7 })).toBe(true);
        });

        it('uncovers a live stimulus', () => {
            expect(row({ mode: 'gabor', phase: 'exposing', total: 3 })).toBe(false);
            expect(row({ mode: 'gabor', phase: 'awaiting', total: 3 })).toBe(false);
        });

        it('leaves a paused live trial uncovered, as today', () => {
            expect(row({ mode: 'gabor', phase: 'awaiting', gate: 'paused', total: 3 })).toBe(false);
        });

        it('covers the finished block', () => {
            expect(row({ mode: 'gabor', phase: 'completed', gate: 'completed', total: 3 })).toBe(true);
        });
    });

    describe('RDS', () => {
        it('covers the arena before the first trial', () => {
            expect(row({ mode: 'rds', phase: 'idle', total: 0 })).toBe(true);
        });

        it('leaves the resting dot field visible between manual trials', () => {
            expect(row({ mode: 'rds', phase: 'idle', total: 1 })).toBe(false);
            expect(row({ mode: 'rds', phase: 'idle', total: 30 })).toBe(false);
        });

        it('covers the arena again after a reset', () => {
            expect(row({ mode: 'rds', phase: 'idle', total: 0 })).toBe(true);
        });

        it('leaves the live trial phases uncovered, as today', () => {
            expect(row({ mode: 'rds', phase: 'cueing', total: 1 })).toBe(false);
            expect(row({ mode: 'rds', phase: 'feedback', total: 1 })).toBe(false);
            expect(row({ mode: 'rds', phase: 'advancing', total: 1 })).toBe(false);
        });

        it('uncovers the stereogram awaiting the answer', () => {
            expect(row({ mode: 'rds', phase: 'awaiting', total: 1 })).toBe(false);
        });

        it('covers the completed block', () => {
            expect(row({ mode: 'rds', phase: 'completed', gate: 'completed', total: 1 })).toBe(true);
            expect(row({ mode: 'rds', phase: 'idle', gate: 'completed', total: 1 })).toBe(true);
        });

        it('leaves a trial paused while awaiting uncovered, as today', () => {
            expect(row({ mode: 'rds', phase: 'awaiting', gate: 'paused', total: 1 })).toBe(false);
        });

        it('covers a paused idle block even after trials', () => {
            expect(row({ mode: 'rds', phase: 'idle', gate: 'paused', total: 4 })).toBe(true);
        });
    });

    describe('Synoptophore', () => {
        it('covers the untried idle arena', () => {
            expect(row({ mode: 'synoptophore', phase: 'idle' })).toBe(true);
        });

        it('keeps covering the idle arena after trials', () => {
            expect(row({ mode: 'synoptophore', phase: 'idle', total: 4 })).toBe(true);
        });

        it('uncovers the alignment surface', () => {
            expect(row({ mode: 'synoptophore', phase: 'aligning' })).toBe(false);
        });
    });

    describe('fusion test', () => {
        it('lifts the shutter in every mode and phase', () => {
            // The L/R card paints its own neutral backdrop over the arena; covering it
            // with the grey curtain would hide the card (`main` never showed it there).
            const overrides: Partial<CurtainInput>[] = [
                { mode: 'gabor', phase: 'idle', total: 0 },
                { mode: 'gabor', phase: 'awaiting', total: 3 },
                { mode: 'rds', phase: 'idle', total: 0 },
                { mode: 'rds', phase: 'idle', total: 3 },
                { mode: 'rds', phase: 'awaiting', total: 3 },
                { mode: 'synoptophore', phase: 'aligning' },
            ];
            for (const overridesOne of overrides) {
                expect(row({ ...overridesOne, fusionTest: true })).toBe(false);
            }
        });
    });
});
