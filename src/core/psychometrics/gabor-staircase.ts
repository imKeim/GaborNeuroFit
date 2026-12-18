/**
 * @file gabor-staircase.ts
 * @description Perceptual learning psychometrics for Gabor orientation training.
 * Pure functions only: the caller owns persistence and rendering.
 *
 * @clinical
 * The 1-up / 3-down rule converges performance at the 79.4% detection threshold,
 * which forces maximum cortical saturation of the amblyopic pathway. Macro stage
 * advancement requires 85% sustained accuracy over a 20-trial window, so spatial
 * frequency rises only after the current constraint is consolidated.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { FlashDurationMode } from '../types/clinical';

/** Input snapshot for a single answered trial. */
export interface GaborTrialInput {
    readonly isCorrect: boolean;
    readonly level: number;
    readonly contrast: number;
    readonly streak: number;
    readonly staircaseStreak: number;
    readonly history: readonly number[];
    readonly allowStageAdvance: boolean;
    readonly allowLowContrast: boolean;
}

/** Result of applying one answered trial. */
export interface GaborTrialResult {
    readonly level: number;
    readonly contrast: number;
    readonly streak: number;
    readonly staircaseStreak: number;
    readonly history: number[];
    /** 1 when the answer increases the correct score, otherwise 0. */
    readonly scoreDelta: number;
}

const MIN_LEVEL = 1;
const MAX_LEVEL = 5;
const WINDOW_ADVANCE = 20;
const WINDOW_DEMOTE = 15;
const ADVANCE_ACCURACY = 0.85;
const DEMOTE_ACCURACY = 0.6;
const ERROR_STEP = 0.08;
const SUCCESS_STEP = 0.05;
const REENTRY_ADVANCE = 0.4;
const REENTRY_DEMOTE = 0.5;
const REENTRY_ERROR = 0.3;

/** Lower contrast boundary: 1% in ultra-low mode, 5% otherwise. */
export function minContrastFor(allowLowContrast: boolean): number {
    return allowLowContrast ? 0.01 : 0.05;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Applies one answered trial to the staircase state.
 * Mirrors the pre-refactor Store.registerResult exactly, including rounding.
 */
export function applyGaborTrial(input: GaborTrialInput): GaborTrialResult {
    const minContrast = minContrastFor(input.allowLowContrast);

    const history = [...input.history, input.isCorrect ? 1 : 0];
    if (history.length > 30) history.shift();

    let level = input.level;
    let contrast = input.contrast;
    let streak = input.streak;
    let staircaseStreak = input.staircaseStreak;
    let scoreDelta = 0;

    // Macro advancement: 85% over the last 20 trials. The Auto Stage Progression
    // switch owns both directions: with it off the stage neither rises nor drops.
    if (input.allowStageAdvance && history.length >= WINDOW_ADVANCE) {
        const sample = history.slice(-WINDOW_ADVANCE);
        const correct = sample.reduce((sum, value) => sum + value, 0);
        if (correct / WINDOW_ADVANCE >= ADVANCE_ACCURACY && level < MAX_LEVEL) {
            const nextLevel = level + 1;
            if (input.isCorrect) {
                scoreDelta = 1;
                streak += 1;
            }
            return {
                level: nextLevel,
                contrast: REENTRY_ADVANCE,
                streak,
                staircaseStreak: 0,
                history: [],
                scoreDelta,
            };
        }
    }

    // Macro demotion: below 60% over the last 15 trials.
    if (input.allowStageAdvance && history.length >= WINDOW_DEMOTE) {
        const sample = history.slice(-WINDOW_DEMOTE);
        const correct = sample.reduce((sum, value) => sum + value, 0);
        if (correct / WINDOW_DEMOTE < DEMOTE_ACCURACY && level > MIN_LEVEL) {
            // Preserved behaviour: a demotion consumes the answer without scoring it.
            return {
                level: level - 1,
                contrast: REENTRY_DEMOTE,
                streak: input.streak,
                staircaseStreak: 0,
                history: [],
                scoreDelta: 0,
            };
        }
    }

    if (input.isCorrect) {
        scoreDelta = 1;
        streak += 1;
        staircaseStreak += 1;

        if (staircaseStreak >= 3) {
            if (contrast <= minContrast) {
                if (input.allowStageAdvance && level < MAX_LEVEL) {
                    level += 1;
                    contrast = REENTRY_ADVANCE;
                }
            } else {
                contrast = Math.max(minContrast, round2(contrast - SUCCESS_STEP));
            }
            staircaseStreak = 0;
        }
    } else {
        streak = 0;
        staircaseStreak = 0;

        if (input.allowStageAdvance && contrast >= 0.7 && level > MIN_LEVEL) {
            level -= 1;
            contrast = REENTRY_ERROR;
        } else {
            contrast = Math.min(1, round2(contrast + ERROR_STEP));
        }
    }

    return { level, contrast, streak, staircaseStreak, history, scoreDelta };
}

const ADAPTIVE_FLASH_MS: Record<number, number> = {
    1: 240,
    2: 200,
    3: 170,
    4: 140,
    5: 110,
};

/**
 * Exposure duration for the current stage.
 * @clinical Exposures below ~200 ms block saccadic cheating.
 */
export function flashDurationMs(mode: FlashDurationMode, level: number): number {
    if (mode === '100') return 100;
    if (mode === '200') return 200;
    if (mode === '350') return 350;
    return ADAPTIVE_FLASH_MS[level] ?? ADAPTIVE_FLASH_MS[1];
}

