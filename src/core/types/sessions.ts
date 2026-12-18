/**
 * @file sessions.ts
 * @description Persisted session records produced by the repository. Pure data,
 * shared by the core and the storage adapters.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { EyeSide, FlashDurationMode, GaborPreset } from './clinical';

/** Fields shared by every persisted session record. */
export interface SessionCore {
    /** Unique record identifier. */
    id: string;
    /** Owning patient profile. */
    userId: string;
    /** Unix timestamp of the session. */
    timestamp: number;
    /** Clinical protocol used during the block. */
    protocol: GaborPreset | 'synoptophore' | 'rds';
}

/** Completed Gabor perceptual learning session. */
export interface GaborSession extends SessionCore {
    score: number;
    total: number;
    level: number;
    /** Final contrast threshold [1..100]. */
    contrast: number;
    speed: FlashDurationMode;
    isAnaglyph: boolean;
    /** Dominant eye contrast balance [10..100]. */
    balance: number;
    lazyEyeSide: EyeSide;
    isFlickerEnabled: boolean;
    isCrowdingEnabled: boolean;
    isPeripheralEnabled: boolean;
    isPermanentCrossEnabled: boolean;
    flankerDistanceCoeff: number;
}

/** Completed vergence session. */
export interface SynoptophoreSession extends SessionCore {
    /** Horizontal deviation remaining at termination, in pixels. */
    synopTargetX: number;
    /** Vertical deviation remaining at termination, in pixels. */
    synopTargetY: number;
    /** Starting deviation distance, in pixels. */
    synopStartDistance: number;
    /** Successful pull or muscular slip. */
    synopOutcome: 'success' | 'slip';
    speed: number;
    isAnaglyph: boolean;
    balance: number;
    lazyEyeSide: EyeSide;
    synopFlickerActive: boolean;
}

/** Completed stereopsis session. */
export interface RdsSession extends SessionCore {
    score: number;
    total: number;
    level: number;
    isAnaglyph: boolean;
    balance: number;
    lazyEyeSide: EyeSide;
    rdsDotSize: number;
    rdsDensity: number;
    /** Final disparity threshold, in pixels. */
    rdsDisparity: number;
}
