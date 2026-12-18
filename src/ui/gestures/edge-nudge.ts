/**
 * @file edge-nudge.ts
 * @description Border tap-and-hold control of the synoptophore target. The outer
 * quarter of the arena is a four-way nudge pad: a tap shifts the target one logical
 * pixel, a hold repeats after 250 ms at 20 Hz, and dragging past 8 logical pixels
 * hands the gesture over to the regular drag. The rules are a port of
 * `main:src/controller/interaction.ts:handleDragStart/handleDragUpdate`, kept as a
 * pure decision plus a small timer owner so the gesture is testable without a browser.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

/** The fraction of each arena side that starts an edge nudge instead of a drag. */
export const EDGE_ZONE = 0.25;

/** Logical pixels of travel that cancel the hold and switch to normal dragging. */
export const EDGE_RELEASE_DISTANCE = 8;

/** Hold delay before the nudge starts repeating, matching the keyboard hold. */
export const EDGE_HOLD_DELAY_MS = 250;

/** Repeat interval of a held nudge: 20 Hz, the legacy edge-hold cadence. */
export const EDGE_HOLD_INTERVAL_MS = 50;

/** One nudge step: -1/0/1 per axis, with corners carrying both axes. */
export interface EdgeVector {
    readonly dx: -1 | 0 | 1;
    readonly dy: -1 | 0 | 1;
}

/** The arena box the press is measured against (a `DOMRect` satisfies it). */
export interface EdgeRect {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
}

/**
 * Maps a press on the arena to a nudge vector, or `null` when the press belongs to
 * the regular drag (the middle half) or lies outside the arena.
 *
 * The comparisons are strict like the legacy build: a press exactly on the 25 % line
 * is still the centre (`nx < 0.25` / `nx > 0.75`), and a corner falls into two bands
 * so it nudges both axes.
 */
export function resolveEdgeNudge(rect: EdgeRect, clientX: number, clientY: number): EdgeVector | null {
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;

    let dx: -1 | 0 | 1 = 0;
    let dy: -1 | 0 | 1 = 0;
    if (nx < EDGE_ZONE) dx = -1;
    else if (nx > 1 - EDGE_ZONE) dx = 1;
    if (ny < EDGE_ZONE) dy = -1;
    else if (ny > 1 - EDGE_ZONE) dy = 1;

    if (dx === 0 && dy === 0) return null;
    return { dx, dy };
}

/** Owner of the tap-and-hold timers; the arena decides what one step does. */
export interface EdgeHold {
    /** True while the hold owns the gesture (the pointer has not travelled past 8 px). */
    readonly active: boolean;
    /** Steps once at once, then repeats every 50 ms after a 250 ms delay. */
    start(vector: EdgeVector): void;
    /**
     * Feeds the logical travel from the press origin. Returns `true` while the hold
     * still owns the gesture (micro-movement is suppressed); once the travel passes
     * 8 logical pixels the hold stops and returns `false` so dragging takes over.
     */
    move(dx: number, dy: number): boolean;
    /** Clears the timers and releases the gesture (pointer up/cancel, pause, unmount). */
    stop(): void;
}

export function createEdgeHold(onStep: (vector: EdgeVector) => void): EdgeHold {
    let delayTimer = 0;
    let repeatTimer = 0;
    let active = false;

    function clearTimers(): void {
        if (delayTimer !== 0) {
            window.clearTimeout(delayTimer);
            delayTimer = 0;
        }
        if (repeatTimer !== 0) {
            window.clearInterval(repeatTimer);
            repeatTimer = 0;
        }
    }

    function stop(): void {
        clearTimers();
        active = false;
    }

    function start(vector: EdgeVector): void {
        stop();
        active = true;
        onStep(vector);
        delayTimer = window.setTimeout(() => {
            delayTimer = 0;
            repeatTimer = window.setInterval(() => onStep(vector), EDGE_HOLD_INTERVAL_MS);
        }, EDGE_HOLD_DELAY_MS);
    }

    function move(dx: number, dy: number): boolean {
        if (!active) return false;
        if (Math.hypot(dx, dy) <= EDGE_RELEASE_DISTANCE) return true;
        stop();
        return false;
    }

    return {
        get active() {
            return active;
        },
        start,
        move,
        stop,
    };
}
