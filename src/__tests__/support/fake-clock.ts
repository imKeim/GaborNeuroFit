/**
 * @file fake-clock.ts
 * @description Deterministic `ClockPort` for unit tests. It keeps pending
 * callbacks in a map, fires them in schedule order on `advance` and exposes
 * `pendingCount`, so a test can prove that no timer was left orphaned.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { ClockPort } from '../../ports/clock.port';

interface FakeTimer {
    at: number;
    callback: () => void;
}

export class FakeClock implements ClockPort {
    private time = 0;
    private lastId = 0;
    private readonly timers = new Map<number, FakeTimer>();

    now(): number {
        return this.time;
    }

    setTimeout(callback: () => void, delayMs: number): number {
        const id = ++this.lastId;
        this.timers.set(id, { at: this.time + delayMs, callback });
        return id;
    }

    clearTimeout(id: number): void {
        this.timers.delete(id);
    }

    get pendingCount(): number {
        return this.timers.size;
    }

    advance(ms: number): void {
        const target = this.time + ms;
        for (;;) {
            let nextId: number | null = null;
            let next: FakeTimer | null = null;
            for (const [id, timer] of this.timers) {
                if (timer.at <= target && (!next || timer.at < next.at)) {
                    nextId = id;
                    next = timer;
                }
            }
            if (nextId === null || !next) break;
            this.timers.delete(nextId);
            this.time = next.at;
            next.callback();
        }
        this.time = target;
    }
}
