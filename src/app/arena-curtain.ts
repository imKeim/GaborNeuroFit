/**
 * @file arena-curtain.ts
 * @description The one decision behind `#calibration-curtain`: should the neutral grey
 * shutter cover the arena right now?
 *
 * The shutter exists to hide the arena when there is nothing legitimate to look at —
 * before the first trial, after the block closed, during a mode swap. It also hides
 * the resting frame of the stereogram between two manual trials, and that is the one
 * case it must not: the RDS arena rests on a static, shape-free dot field
 * (`arena.renderIdle`), which is exactly the stereo adaptation the patient needs to
 * keep between answers. Covering it with grey turned every answer into a flash.
 *
 * The exception is deliberately exact:
 * - only `rds` — the Gabor and synoptophore resting frames are empty;
 * - only a `running` block — a paused or completed block never takes the exception;
 * - only `idle` — every live phase paints its own frame;
 * - only after at least one answered trial (`total > 0`) — an untried block still
 *   opens behind the shutter, and a reset (`total` back to 0) closes it again;
 * - never while the fusion test is up, which owns the arena outright.
 *
 * Pure by design: plain values in, boolean out. No framework, no side effects.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { SessionGate } from '../core/session/session-gate';
import type { AppMode } from '../core/types/clinical';
import type { TrialPhase } from '../core/types/runtime';

export interface CurtainInput {
    readonly mode: AppMode;
    readonly phase: TrialPhase;
    readonly gate: SessionGate;
    readonly fusionTest: boolean;
    /** Trials answered in the current block; `0` means the block has not started. */
    readonly total: number;
}

/**
 * `true` when the protective shutter must cover the arena.
 *
 * @see file header for why the RDS inter-trial resting frame is the only exclusion.
 */
export function shouldShowCurtain(input: CurtainInput): boolean {
    // The L/R card owns the arena outright: its own backdrop is the neutral one.
    if (input.fusionTest) return false;
    if (input.gate === 'completed') return true;
    if (input.phase === 'completed') return true;
    if (input.phase !== 'idle') return false;

    // The resting RDS dot field after at least one manual trial stays visible.
    if (input.mode === 'rds' && input.gate === 'running' && input.total > 0) return false;
    return true;
}
