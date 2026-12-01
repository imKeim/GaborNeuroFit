import { describe, expect, it } from 'vitest';
import { selectArenaFrame, type ArenaFrameInput } from '../app/arena-frame';

/**
 * The shell repaints the arena after every layout change. The selector is the only
 * place that decides what the arena is showing, so this matrix is the contract:
 * a static frame is repainted, a running loop is left alone, and the pause / the
 * L/R card keep the precedence the shell had before (decision R43).
 */
const base: ArenaFrameInput = {
    mode: 'gabor',
    phase: 'idle',
    paused: false,
    sessionCompleted: false,
    fusionTest: false,
    gaborAnimated: false,
    gaborStatic: false,
    synopFlicker: false,
};

const input = (patch: Partial<ArenaFrameInput>): ArenaFrameInput => ({ ...base, ...patch });

describe('arena frame after a resize', () => {
    it('lets the L/R calibration card win over every phase and the pause', () => {
        for (const mode of ['gabor', 'rds', 'synoptophore'] as const) {
            for (const phase of ['idle', 'cueing', 'exposing', 'awaiting', 'aligning', 'pulling', 'completed'] as const) {
                expect(selectArenaFrame(input({ mode, phase, fusionTest: true, paused: true }))).toBe('fusion-test');
            }
        }
    });

    it('repaints the resting frame while paused, whatever the mode', () => {
        expect(selectArenaFrame(input({ phase: 'awaiting', paused: true, gaborStatic: true }))).toBe('idle');
        expect(selectArenaFrame(input({ mode: 'rds', phase: 'awaiting', paused: true }))).toBe('idle');
        expect(selectArenaFrame(input({ mode: 'synoptophore', phase: 'aligning', paused: true }))).toBe('idle');
    });

    it('repaints the resting frame in idle and completed', () => {
        for (const mode of ['gabor', 'rds', 'synoptophore'] as const) {
            expect(selectArenaFrame(input({ mode, phase: 'idle' }))).toBe('idle');
            expect(selectArenaFrame(input({ mode, phase: 'completed' }))).toBe('idle');
        }
    });

    it('keeps the resting frame on a block the timer closed mid-phase', () => {
        // The fatigue timer leaves the machine in its live phase; the curtain owns it.
        expect(selectArenaFrame(input({ mode: 'synoptophore', phase: 'aligning', sessionCompleted: true }))).toBe('idle');
        expect(selectArenaFrame(input({ phase: 'awaiting', gaborStatic: true, sessionCompleted: true }))).toBe('idle');
        // Even a running loop must not repaint the dead phase.
        expect(
            selectArenaFrame(input({ mode: 'synoptophore', phase: 'aligning', synopFlicker: true, sessionCompleted: true })),
        ).toBe('idle');
    });

    it('repaints the synoptophore targets when the flicker loop is off', () => {
        expect(selectArenaFrame(input({ mode: 'synoptophore', phase: 'aligning' }))).toBe('synoptophore');
        expect(selectArenaFrame(input({ mode: 'synoptophore', phase: 'pulling' }))).toBe('synoptophore');
    });

    it('leaves the flickering synoptophore to its loop', () => {
        expect(selectArenaFrame(input({ mode: 'synoptophore', phase: 'aligning', synopFlicker: true }))).toBe('live');
        expect(selectArenaFrame(input({ mode: 'synoptophore', phase: 'pulling', synopFlicker: true }))).toBe('live');
    });

    it('leaves the running stereogram to its noise loop', () => {
        expect(selectArenaFrame(input({ mode: 'rds', phase: 'awaiting' }))).toBe('live');
        // The cue and the feedback hold the resting stereogram, not a blank arena.
        expect(selectArenaFrame(input({ mode: 'rds', phase: 'cueing' }))).toBe('idle');
        expect(selectArenaFrame(input({ mode: 'rds', phase: 'feedback' }))).toBe('idle');
        expect(selectArenaFrame(input({ mode: 'rds', phase: 'advancing' }))).toBe('idle');
    });

    it('repaints a static Gabor patch that owns no loop', () => {
        for (const phase of ['awaiting', 'feedback', 'advancing', 'cueing'] as const) {
            expect(selectArenaFrame(input({ phase, gaborStatic: true }))).toBe('gabor');
        }
        expect(selectArenaFrame(input({ phase: 'exposing' }))).toBe('gabor');
    });

    it('shows no patch in a timed flash phase that already cleared the arena', () => {
        const timed = { gaborStatic: false };
        expect(selectArenaFrame(input({ ...timed, phase: 'awaiting' }))).toBe('idle');
        expect(selectArenaFrame(input({ ...timed, phase: 'feedback' }))).toBe('idle');
        expect(selectArenaFrame(input({ ...timed, phase: 'cueing' }))).toBe('idle');
        expect(selectArenaFrame(input({ ...timed, phase: 'advancing' }))).toBe('idle');
    });

    it('leaves the patch to the Gabor loop while it is still ticking', () => {
        expect(selectArenaFrame(input({ phase: 'exposing', gaborAnimated: true }))).toBe('live');
        expect(selectArenaFrame(input({ phase: 'awaiting', gaborStatic: true, gaborAnimated: true }))).toBe('live');
        // Dynamic crowding animates the flanks only: the loop is alive during the flash.
        expect(selectArenaFrame(input({ phase: 'exposing', gaborStatic: false, gaborAnimated: true }))).toBe('live');
        // Outside the ticking phases the patch is static again.
        expect(selectArenaFrame(input({ phase: 'feedback', gaborStatic: true, gaborAnimated: true }))).toBe('gabor');
    });
});
