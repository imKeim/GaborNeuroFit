/**
 * @file edge-nudge.test.ts
 * @description Border tap-and-hold control of the synoptophore target. The outer
 * quarter of the arena is a four-way nudge pad: a tap shifts the target one logical
 * pixel, a hold repeats after 250 ms at 20 Hz, and dragging past 8 logical pixels
 * hands the gesture over to the regular drag (port of
 * `main:src/controller/interaction.ts:handleDragStart/handleDragUpdate`).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    EDGE_HOLD_DELAY_MS,
    EDGE_HOLD_INTERVAL_MS,
    EDGE_ZONE,
    createEdgeHold,
    resolveEdgeNudge,
} from '../ui/gestures/edge-nudge';

const ARENA = { left: 100, top: 50, width: 200, height: 200 };

/** Converts normalized arena coordinates to client pixels. */
const at = (nx: number, ny: number): [number, number] => [
    ARENA.left + ARENA.width * nx,
    ARENA.top + ARENA.height * ny,
];

describe('resolveEdgeNudge', () => {
    it('leaves the middle half of the arena to the regular drag', () => {
        expect(resolveEdgeNudge(ARENA, ...at(0.5, 0.5))).toBeNull();
    });

    it('maps the four cardinal edges to their direction', () => {
        expect(resolveEdgeNudge(ARENA, ...at(0.1, 0.5))).toEqual({ dx: -1, dy: 0 });
        expect(resolveEdgeNudge(ARENA, ...at(0.9, 0.5))).toEqual({ dx: 1, dy: 0 });
        expect(resolveEdgeNudge(ARENA, ...at(0.5, 0.1))).toEqual({ dx: 0, dy: -1 });
        expect(resolveEdgeNudge(ARENA, ...at(0.5, 0.9))).toEqual({ dx: 0, dy: 1 });
    });

    it('moves both axes when a corner falls into two border bands', () => {
        expect(resolveEdgeNudge(ARENA, ...at(0.1, 0.1))).toEqual({ dx: -1, dy: -1 });
        expect(resolveEdgeNudge(ARENA, ...at(0.9, 0.1))).toEqual({ dx: 1, dy: -1 });
        expect(resolveEdgeNudge(ARENA, ...at(0.1, 0.9))).toEqual({ dx: -1, dy: 1 });
        expect(resolveEdgeNudge(ARENA, ...at(0.9, 0.9))).toEqual({ dx: 1, dy: 1 });
    });

    it('treats the border itself as the centre, matching the strict legacy comparisons', () => {
        expect(resolveEdgeNudge(ARENA, ...at(EDGE_ZONE, 0.5))).toBeNull();
        expect(resolveEdgeNudge(ARENA, ...at(1 - EDGE_ZONE, 0.5))).toBeNull();
        expect(resolveEdgeNudge(ARENA, ...at(0.5, EDGE_ZONE))).toBeNull();
        expect(resolveEdgeNudge(ARENA, ...at(0.5, 1 - EDGE_ZONE))).toBeNull();
    });

    it('ignores a press outside the arena or an arena with no size', () => {
        expect(resolveEdgeNudge(ARENA, ARENA.left - 1, ARENA.top + 100)).toBeNull();
        expect(resolveEdgeNudge(ARENA, ARENA.left + 100, ARENA.top + ARENA.height + 1)).toBeNull();
        expect(resolveEdgeNudge({ ...ARENA, width: 0 }, ...at(0.1, 0.1))).toBeNull();
    });
});

describe('createEdgeHold', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('steps once immediately, then repeats every 50 ms after a 250 ms delay', () => {
        const onStep = vi.fn();
        const hold = createEdgeHold(onStep);

        hold.start({ dx: -1, dy: 0 });
        expect(onStep).toHaveBeenCalledTimes(1);
        expect(onStep).toHaveBeenLastCalledWith({ dx: -1, dy: 0 });

        vi.advanceTimersByTime(EDGE_HOLD_DELAY_MS - 1);
        expect(onStep).toHaveBeenCalledTimes(1);

        // The 250 ms timer only arms the interval; its first tick is 50 ms later.
        vi.advanceTimersByTime(1);
        expect(onStep).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(EDGE_HOLD_INTERVAL_MS);
        expect(onStep).toHaveBeenCalledTimes(2);

        vi.advanceTimersByTime(EDGE_HOLD_INTERVAL_MS * 2);
        expect(onStep).toHaveBeenCalledTimes(4);
    });

    it('keeps holding through micro-movement up to 8 logical pixels', () => {
        const onStep = vi.fn();
        const hold = createEdgeHold(onStep);
        hold.start({ dx: 0, dy: 1 });

        expect(hold.active).toBe(true);
        expect(hold.move(5, 6)).toBe(true);
        vi.advanceTimersByTime(EDGE_HOLD_DELAY_MS + EDGE_HOLD_INTERVAL_MS * 2);
        expect(onStep.mock.calls.length).toBeGreaterThan(1);
        expect(hold.active).toBe(true);
    });

    it('releases the hold when the pointer travels past 8 logical pixels', () => {
        const onStep = vi.fn();
        const hold = createEdgeHold(onStep);
        hold.start({ dx: 1, dy: 0 });
        vi.advanceTimersByTime(100);

        expect(hold.move(9, 0)).toBe(false);
        expect(hold.active).toBe(false);

        vi.advanceTimersByTime(500);
        expect(onStep).toHaveBeenCalledTimes(1);
    });

    it('stops repeating on stop and can start again without stacking timers', () => {
        const onStep = vi.fn();
        const hold = createEdgeHold(onStep);
        hold.start({ dx: 0, dy: -1 });
        hold.stop();
        expect(hold.active).toBe(false);

        vi.advanceTimersByTime(500);
        expect(onStep).toHaveBeenCalledTimes(1);

        hold.start({ dx: 0, dy: -1 });
        vi.advanceTimersByTime(EDGE_HOLD_DELAY_MS + EDGE_HOLD_INTERVAL_MS);
        expect(onStep).toHaveBeenCalledTimes(3);
    });

    it('replaces a running hold when started again', () => {
        const onStep = vi.fn();
        const hold = createEdgeHold(onStep);
        hold.start({ dx: -1, dy: 0 });
        hold.start({ dx: 1, dy: 0 });

        vi.advanceTimersByTime(EDGE_HOLD_DELAY_MS + EDGE_HOLD_INTERVAL_MS);
        // One immediate step per start plus one repeat tick, never double steps.
        expect(onStep).toHaveBeenCalledTimes(3);
        expect(onStep).toHaveBeenLastCalledWith({ dx: 1, dy: 0 });
    });
});
