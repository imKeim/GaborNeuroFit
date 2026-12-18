/**
 * @file swipe.ts
 * @description A horizontal swipe across the arena is an answer. The decision is a
 * pure function of the pointer travel and the time it took, and the bookkeeping that
 * feeds it is a tiny tracker, so the whole gesture can be tested without a browser.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

/** The direction a swipe resolves to. */
export type SwipeDirection = 'left' | 'right';

/** One finished gesture, measured in CSS pixels and milliseconds. */
export interface SwipeSample {
    /** Horizontal travel: negative is left. */
    readonly dx: number;
    /** Vertical travel; a diagonal flick is not an answer. */
    readonly dy: number;
    readonly durationMs: number;
}

/** The corridor that separates a deliberate answer from a scroll or a slow drag. */
export interface SwipeLimits {
    /** Horizontal travel that commits the answer. */
    readonly minDistance: number;
    /** Vertical travel that disqualifies it. */
    readonly maxCrossAxis: number;
    /** Anything slower is a drag, not a flick. */
    readonly maxDurationMs: number;
}

/**
 * Port of `main:src/controller/interaction.ts:handleDragEnd`: `deltaTime <= 300`,
 * `|deltaX| >= 45`, `|deltaY| <= 45`. The numbers are the reference build's, kept
 * verbatim so the gesture feels the same as the one the patients already trained on.
 */
export const SWIPE_LIMITS: SwipeLimits = {
    minDistance: 45,
    maxCrossAxis: 45,
    maxDurationMs: 300,
};

/**
 * Resolves a finished gesture into an answer direction.
 *
 * The diagonal case is refused on purpose: the synoptophore drag and the L/R test
 * reuse the same surface, and a tilted thumb must not answer a trial by accident.
 */
export function resolveSwipe(sample: SwipeSample, limits: SwipeLimits = SWIPE_LIMITS): SwipeDirection | null {
    if (!Number.isFinite(sample.durationMs) || sample.durationMs < 0) return null;
    if (sample.durationMs > limits.maxDurationMs) return null;
    if (Math.abs(sample.dx) < limits.minDistance) return null;
    if (Math.abs(sample.dy) > limits.maxCrossAxis) return null;
    return sample.dx < 0 ? 'left' : 'right';
}

/** An in-flight gesture: which finger started it and where. */
interface ActiveSwipe {
    readonly pointerId: number;
    readonly x: number;
    readonly y: number;
    readonly at: number;
}

/**
 * Remembers the origin of the current gesture.
 *
 * A second finger abandons the gesture instead of answering it: a pinch or a
 * two-handed hold is never a deliberate left/right decision, and the legacy build
 * refused multi-touch over the canvas for the same reason.
 */
export interface SwipeTracker {
    /** Records the start of a gesture; the first live pointer owns it. */
    start(pointerId: number, x: number, y: number, at: number): void;
    /** Finishes the gesture that `pointerId` started, or `null` if it moved on. */
    end(pointerId: number, x: number, y: number, at: number, limits?: SwipeLimits): SwipeDirection | null;
    /** Drops the gesture without answering (pointer cancel, pause, mode switch). */
    cancel(pointerId?: number): void;
}

export function createSwipeTracker(): SwipeTracker {
    let active: ActiveSwipe | null = null;

    return {
        start(pointerId, x, y, at) {
            if (active !== null) {
                active = null;
                return;
            }
            active = { pointerId, x, y, at };
        },

        end(pointerId, x, y, at, limits = SWIPE_LIMITS) {
            if (active === null || active.pointerId !== pointerId) return null;
            const origin = active;
            active = null;
            return resolveSwipe({ dx: x - origin.x, dy: y - origin.y, durationMs: at - origin.at }, limits);
        },

        cancel(pointerId) {
            if (pointerId !== undefined && active !== null && active.pointerId !== pointerId) return;
            active = null;
        },
    };
}
