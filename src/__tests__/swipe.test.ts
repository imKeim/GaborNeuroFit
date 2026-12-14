/**
 * @file swipe.test.ts
 * @description The answer gesture is a corridor, not a direction check: 45 px of
 * travel inside 300 ms, no more than 45 px of drift. Every boundary is pinned,
 * because the reference build's feel depends on these exact numbers.
 */

import { describe, it, expect } from 'vitest';
import { createSwipeTracker, resolveSwipe, SWIPE_LIMITS } from '../ui/gestures/swipe';

describe('resolveSwipe', () => {
    it('keeps the reference thresholds', () => {
        expect(SWIPE_LIMITS).toEqual({ minDistance: 45, maxCrossAxis: 45, maxDurationMs: 300 });
    });

    it('answers a left flick', () => {
        expect(resolveSwipe({ dx: -120, dy: 4, durationMs: 140 })).toBe('left');
    });

    it('answers a right flick', () => {
        expect(resolveSwipe({ dx: 120, dy: -4, durationMs: 140 })).toBe('right');
    });

    it('accepts the exact lower bound of the travel', () => {
        expect(resolveSwipe({ dx: -45, dy: 0, durationMs: 120 })).toBe('left');
        expect(resolveSwipe({ dx: 45, dy: 0, durationMs: 120 })).toBe('right');
    });

    it('refuses one pixel short of the travel', () => {
        expect(resolveSwipe({ dx: -44, dy: 0, durationMs: 120 })).toBeNull();
        expect(resolveSwipe({ dx: 44, dy: 0, durationMs: 120 })).toBeNull();
    });

    it('accepts the exact time limit and refuses the next millisecond', () => {
        expect(resolveSwipe({ dx: 90, dy: 0, durationMs: 300 })).toBe('right');
        expect(resolveSwipe({ dx: 90, dy: 0, durationMs: 301 })).toBeNull();
    });

    it('refuses a negative duration instead of treating it as instant', () => {
        expect(resolveSwipe({ dx: 90, dy: 0, durationMs: -1 })).toBeNull();
    });

    it('accepts drift up to the corridor and refuses a diagonal beyond it', () => {
        expect(resolveSwipe({ dx: 120, dy: 45, durationMs: 150 })).toBe('right');
        expect(resolveSwipe({ dx: 120, dy: -45, durationMs: 150 })).toBe('right');
        expect(resolveSwipe({ dx: 120, dy: 46, durationMs: 150 })).toBeNull();
    });

    it('refuses a vertical drag even when it is fast and long', () => {
        expect(resolveSwipe({ dx: 10, dy: 200, durationMs: 100 })).toBeNull();
    });

    it('honours custom limits', () => {
        const limits = { minDistance: 10, maxCrossAxis: 10, maxDurationMs: 1000 };
        expect(resolveSwipe({ dx: 20, dy: 5, durationMs: 500 }, limits)).toBe('right');
        expect(resolveSwipe({ dx: 20, dy: 5, durationMs: 500 })).toBeNull();
    });
});

describe('createSwipeTracker', () => {
    it('resolves the gesture the pointer started', () => {
        const tracker = createSwipeTracker();
        tracker.start(1, 300, 400, 1000);
        expect(tracker.end(1, 180, 402, 1120)).toBe('left');
    });

    it('drops the gesture when another finger joins', () => {
        const tracker = createSwipeTracker();
        tracker.start(1, 300, 400, 1000);
        tracker.start(2, 320, 420, 1010);
        expect(tracker.end(1, 180, 400, 1100)).toBeNull();
        expect(tracker.end(2, 160, 420, 1100)).toBeNull();
    });

    it('ignores a pointer that never started a gesture', () => {
        const tracker = createSwipeTracker();
        tracker.start(1, 300, 400, 1000);
        expect(tracker.end(2, 100, 400, 1050)).toBeNull();
        expect(tracker.end(1, 100, 400, 1050)).toBe('left');
    });

    it('forgets the gesture on cancel', () => {
        const tracker = createSwipeTracker();
        tracker.start(1, 300, 400, 1000);
        tracker.cancel(1);
        expect(tracker.end(1, 100, 400, 1050)).toBeNull();
    });

    it('does not cancel a gesture of another pointer', () => {
        const tracker = createSwipeTracker();
        tracker.start(1, 300, 400, 1000);
        tracker.cancel(2);
        expect(tracker.end(1, 100, 400, 1050)).toBe('left');
    });

    it('measures every gesture from its own origin', () => {
        const tracker = createSwipeTracker();
        tracker.start(1, 300, 400, 1000);
        expect(tracker.end(1, 180, 400, 1100)).toBe('left');
        tracker.start(1, 100, 400, 2000);
        expect(tracker.end(1, 220, 400, 2100)).toBe('right');
    });
});
