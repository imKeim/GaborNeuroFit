/**
 * @file session-gate.ts
 * @description The one lifecycle gate of a session. `paused` and `completed` are
 * still the only mutable flags, but every decision reads the derived gate and the
 * capability table instead of combining the pair by hand.
 *
 * `completed` dominates `paused`: a finished block is never "just paused", so the
 * gate has exactly three states and the whole state space is one switch.
 *
 * Pure by design: no framework, no imports, no side effects.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

/** The mutually exclusive lifecycle states of a session. */
export type SessionGate = 'running' | 'paused' | 'completed';

/** The two mutable flags the gate is derived from. */
export interface SessionFlags {
    readonly completed: boolean;
    readonly paused: boolean;
}

/** `completed` dominates `paused`: a finished block is never "just paused". */
export function sessionGate(flags: SessionFlags): SessionGate {
    if (flags.completed) return 'completed';
    if (flags.paused) return 'paused';
    return 'running';
}

/** What the session allows while the gate is in a given state. */
export interface SessionCapabilities {
    /** What the primary button does: proceed, resume or reset the block. */
    readonly primary: 'proceed' | 'resume' | 'reset';
    /** Left/right answers are accepted. */
    readonly answer: boolean;
    /** The synoptophore target may be moved. */
    readonly target: boolean;
    /** The alignment surface accepts a drag. */
    readonly drag: boolean;
}

export const SESSION_CAPABILITIES: Readonly<Record<SessionGate, SessionCapabilities>> = {
    running: { primary: 'proceed', answer: true, target: true, drag: true },
    paused: { primary: 'resume', answer: false, target: false, drag: false },
    completed: { primary: 'reset', answer: false, target: false, drag: false },
};
