/**
 * @file rds-staircase.test.ts
 * @description Pins stereopsis behaviour: three-down disparity reduction, single
 * error widening, stage mapping and the 20-entry rolling history.
 */

import { describe, it, expect } from 'vitest';
import { applyRdsTrial, levelFromDisparity, type RdsTrialInput } from '../core/psychometrics/rds-staircase';

const base: RdsTrialInput = {
    isCorrect: true,
    disparity: 4,
    streak: 0,
    staircaseStreak: 0,
    history: [],
};

describe('RDS stage mapping', () => {
    it.each([
        [8, 1],
        [7, 1],
        [6, 2],
        [5, 2],
        [4, 3],
        [3, 3],
        [2, 4],
        [1, 5],
    ])('maps disparity %i to level %i', (disparity, level) => {
        expect(levelFromDisparity(disparity as number)).toBe(level);
    });
});

describe('RDS staircase', () => {
    it('reduces disparity on the third consecutive correct answer', () => {
        const result = applyRdsTrial({ ...base, staircaseStreak: 2 });
        expect([result.disparity, result.staircaseStreak, result.level]).toEqual([3, 0, 3]);
    });

    it('never drops below one pixel', () => {
        const result = applyRdsTrial({ ...base, disparity: 1, staircaseStreak: 2 });
        expect(result.disparity).toBe(1);
        expect(result.level).toBe(5);
    });

    it('widens disparity on a single error and resets streaks', () => {
        const result = applyRdsTrial({ ...base, isCorrect: false, disparity: 5, streak: 4, staircaseStreak: 2 });
        expect([result.disparity, result.streak, result.staircaseStreak, result.scoreDelta]).toEqual([6, 0, 0, 0]);
    });

    it('never widens beyond eight pixels', () => {
        expect(applyRdsTrial({ ...base, isCorrect: false, disparity: 8 }).disparity).toBe(8);
    });

    it('keeps only the last 20 history entries', () => {
        const result = applyRdsTrial({ ...base, history: Array.from({ length: 25 }, () => 1) });
        expect(result.history.length).toBe(20);
        expect(result.history.at(-1)).toBe(1);
    });

    it('counts a correct answer once', () => {
        expect(applyRdsTrial(base).scoreDelta).toBe(1);
        expect(applyRdsTrial({ ...base, isCorrect: false }).scoreDelta).toBe(0);
    });
});
