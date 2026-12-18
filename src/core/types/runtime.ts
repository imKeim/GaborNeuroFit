/**
 * @file runtime.ts
 * @description Runtime snapshot of an active training session. This is the only
 * shape the interface is allowed to render. It is produced by the session runtime
 * and consumed by the HUD model; it is never persisted.
 *
 * The union is discriminated by `mode`, so a Synoptophore phase can never be
 * attached to a Gabor snapshot by mistake.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { SessionGate } from '../session/session-gate';
import type { AppMode, EyeSide } from './clinical';

/** Gabor trial phases. */
export type GaborPhase = 'idle' | 'cueing' | 'exposing' | 'awaiting' | 'feedback' | 'advancing' | 'completed';

/** Random dot stereogram trial phases. */
export type RdsPhase = 'idle' | 'cueing' | 'awaiting' | 'feedback' | 'advancing' | 'completed';

/** Synoptophore session phases. */
export type SynopPhase = 'idle' | 'aligning' | 'pulling' | 'completed';

/** Any phase, kept for generic helpers such as the HUD model. */
export type TrialPhase = GaborPhase | RdsPhase | SynopPhase;

/** Fields shared by every mode. */
export interface SessionBase {
    /**
     * The derived lifecycle gate every consumer decides from. It is a pure function
     * of the two raw flags below; `completed` dominates `paused`.
     */
    readonly gate: SessionGate;
    /**
     * Raw rest flag written by the runtime: clocks and render loops are frozen.
     * Kept public for diagnostics and tests; decisions read `gate`.
     * @internal
     */
    readonly paused: boolean;
    /** Protective shutter covers the arena. */
    readonly curtainActive: boolean;
    /**
     * Raw completion flag written by the runtime and the fatigue timer. Kept public for
     * diagnostics and tests; decisions read `gate`.
     * @internal
     */
    readonly sessionCompleted: boolean;
    /** L/R alignment calibration pattern is blocking the arena. */
    readonly fusionTestActive: boolean;
}

/** Gabor perceptual learning snapshot. */
export interface GaborSessionSnapshot extends SessionBase {
    readonly mode: 'gabor';
    readonly phase: GaborPhase;
    readonly score: number;
    readonly total: number;
    readonly streak: number;
    readonly staircaseStreak: number;
    readonly contrast: number;
    readonly level: number;
    readonly history: readonly number[];
    /** Orientation of the current stimulus in degrees. */
    readonly angleDeg: number;
    /** Exposure duration of the current stimulus in milliseconds. */
    readonly flashDurationMs: number;
    /** The 900 ms inter-trial rest is counting down. */
    readonly autoAdvancePending: boolean;
}

/** Stereopsis snapshot. */
export interface RdsSessionSnapshot extends SessionBase {
    readonly mode: 'rds';
    readonly phase: RdsPhase;
    readonly score: number;
    readonly total: number;
    readonly streak: number;
    readonly staircaseStreak: number;
    readonly disparity: number;
    readonly level: number;
    readonly targetSide: EyeSide;
    readonly targetY: number;
    readonly driftX: number;
    readonly driftY: number;
    readonly history: readonly number[];
    readonly autoAdvancePending: boolean;
}

/** Vergence snapshot. */
export interface SynopSessionSnapshot extends SessionBase {
    readonly mode: 'synoptophore';
    readonly phase: SynopPhase;
    readonly score: number;
    /** Current horizontal offset from the geometric center, in virtual pixels. */
    readonly targetX: number;
    /** Current vertical offset from the geometric center, in virtual pixels. */
    readonly targetY: number;
    /** Euclidean distance captured when the fusion lock started. */
    readonly pullStartDistance: number;
    /** 10 Hz alpha-resonance stimulation of the lazy eye target. */
    readonly flickerActive: boolean;
}

/** Complete runtime snapshot of whichever mode is active. */
export type SessionSnapshot = GaborSessionSnapshot | RdsSessionSnapshot | SynopSessionSnapshot;

/** Narrowing helper for callers that switch on the active mode. */
export function isMode<M extends AppMode>(
    snapshot: SessionSnapshot,
    mode: M
): snapshot is Extract<SessionSnapshot, { mode: M }> {
    return snapshot.mode === mode;
}

