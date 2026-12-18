/**
 * @file rds-staircase.ts
 * @description Stereopsis psychometrics for random dot stereogram training.
 * Pure functions only.
 *
 * @clinical
 * Three consecutive correct decodings reduce binocular disparity by one pixel;
 * a single error widens it. Reaching 1 px demonstrates micro-stereopsis of roughly
 * 20 arcseconds. The 1..8 px range maps onto five clinical stages.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

export const MIN_DISPARITY = 1;
export const MAX_DISPARITY = 8;

export interface RdsTrialInput {
    readonly isCorrect: boolean;
    readonly disparity: number;
    readonly streak: number;
    readonly staircaseStreak: number;
    readonly history: readonly number[];
}

export interface RdsTrialResult {
    readonly disparity: number;
    readonly level: 1 | 2 | 3 | 4 | 5;
    readonly streak: number;
    readonly staircaseStreak: number;
    readonly history: number[];
    readonly scoreDelta: number;
}

/** Maps a pixel disparity onto the five clinical stages. */
export function levelFromDisparity(disparity: number): 1 | 2 | 3 | 4 | 5 {
    if (disparity >= 7) return 1;
    if (disparity >= 5) return 2;
    if (disparity >= 3) return 3;
    if (disparity === 2) return 4;
    return 5;
}

/**
 * Applies one answered stereogram trial.
 * Mirrors the pre-refactor RdsController.submitAnswer exactly.
 */
export function applyRdsTrial(input: RdsTrialInput): RdsTrialResult {
    let disparity = input.disparity;
    let streak = input.streak;
    let staircaseStreak = input.staircaseStreak;
    let scoreDelta = 0;

    const history = [...input.history, input.isCorrect ? 1 : 0];

    if (input.isCorrect) {
        scoreDelta = 1;
        streak += 1;
        staircaseStreak += 1;
        if (staircaseStreak >= 3) {
            if (disparity > MIN_DISPARITY) disparity -= 1;
            staircaseStreak = 0;
        }
    } else {
        streak = 0;
        staircaseStreak = 0;
        if (disparity < MAX_DISPARITY) disparity += 1;
    }

    while (history.length > 20) history.shift();

    return {
        disparity,
        level: levelFromDisparity(disparity),
        streak,
        staircaseStreak,
        history,
        scoreDelta,
    };
}
