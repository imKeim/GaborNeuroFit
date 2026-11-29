/**
 * @file gabor-staircase.test.ts
 * @description Pins the clinical behaviour of the 1-up / 3-down staircase to the
 * values produced by the pre-refactor implementation. Any change here is a change
 * in therapy, not a refactor.
 */

import { describe, it, expect } from 'vitest';
import {
    applyGaborTrial,
    flashDurationMs,
    minContrastFor,
    type GaborTrialInput,
} from '../core/psychometrics/gabor-staircase';
import type { FlashDurationMode } from '../core/types/clinical';

const base: GaborTrialInput = {
    isCorrect: true,
    level: 1,
    contrast: 0.5,
    streak: 0,
    staircaseStreak: 0,
    history: [],
    allowStageAdvance: true,
    allowLowContrast: false,
};

describe('Gabor staircase', () => {
    it('adds 0.08 on error with two-decimal rounding', () => {
        const result = applyGaborTrial({ ...base, isCorrect: false });
        expect(result.contrast).toBe(0.58);
        expect(result.scoreDelta).toBe(0);
    });

    it('subtracts 0.05 on the third consecutive correct answer', () => {
        const result = applyGaborTrial({ ...base, staircaseStreak: 2 });
        expect(result.contrast).toBe(0.45);
        expect(result.staircaseStreak).toBe(0);
        expect(result.scoreDelta).toBe(1);
    });

    it('respects the standard 5% floor', () => {
        expect(minContrastFor(false)).toBe(0.05);
        expect(minContrastFor(true)).toBe(0.01);
    });

    it('promotes to the next stage when correct at the ultra-low floor', () => {
        const result = applyGaborTrial({
            ...base,
            contrast: 0.01,
            staircaseStreak: 2,
            allowLowContrast: true,
        });
        expect([result.level, result.contrast]).toEqual([2, 0.4]);
    });

    it('advances the stage at 85% over the last 20 trials and clears history', () => {
        const result = applyGaborTrial({ ...base, history: Array.from({ length: 19 }, () => 1) });
        expect([result.level, result.contrast, result.history.length, result.scoreDelta]).toEqual([2, 0.4, 0, 1]);
    });

    it('does not advance beyond stage 5', () => {
        const result = applyGaborTrial({
            ...base,
            level: 5,
            contrast: 0.5,
            staircaseStreak: 2,
            history: Array.from({ length: 19 }, () => 1),
        });
        expect(result.level).toBe(5);
        expect(result.contrast).toBe(0.45);
    });

    it('demotes below 60% over 15 trials and consumes the answer without scoring it', () => {
        const result = applyGaborTrial({
            ...base,
            level: 3,
            contrast: 0.6,
            streak: 4,
            history: Array.from({ length: 14 }, () => 0),
        });
        expect([result.level, result.contrast, result.streak, result.scoreDelta]).toEqual([2, 0.5, 4, 0]);
    });

    it('never demotes on error when stage advance is disabled', () => {
        const result = applyGaborTrial({
            ...base,
            isCorrect: false,
            level: 3,
            contrast: 0.75,
            allowStageAdvance: false,
        });
        expect([result.level, result.contrast]).toEqual([3, 0.83]);
    });

    it('keeps at most 30 history entries', () => {
        const result = applyGaborTrial({ ...base, history: Array.from({ length: 40 }, () => 1) });
        expect(result.history.length).toBeLessThanOrEqual(30);
    });

    it('resets streaks on error', () => {
        const result = applyGaborTrial({ ...base, isCorrect: false, streak: 5, staircaseStreak: 2 });
        expect([result.streak, result.staircaseStreak]).toEqual([0, 0]);
    });
});

describe('flash duration', () => {
    it('maps fixed exposure modes', () => {
        const modes: FlashDurationMode[] = ['100', '200', '350'];
        expect(modes.map((mode) => flashDurationMs(mode, 3))).toEqual([100, 200, 350]);
    });

    it('maps adaptive stages 1..5 to 240/200/170/140/110 ms', () => {
        expect([1, 2, 3, 4, 5].map((level) => flashDurationMs('adaptive', level))).toEqual([
            240, 200, 170, 140, 110,
        ]);
    });

    it('falls back to stage 1 timing for an unknown level', () => {
        expect(flashDurationMs('adaptive', 99)).toBe(240);
    });
});
