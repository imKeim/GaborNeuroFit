/**
 * @file clock.port.ts
 * @description Time contract. The core never calls a global timer directly:
 * tests provide a fake clock, the browser provides the real one.
 */

export interface ClockPort {
    /** Monotonic milliseconds. */
    now(): number;
    /** Schedules a one-shot callback and returns its identifier. */
    setTimeout(callback: () => void, delayMs: number): number;
    /** Cancels a scheduled callback. */
    clearTimeout(id: number): void;
}
