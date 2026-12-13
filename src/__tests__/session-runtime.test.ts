/**
 * @file session-runtime.test.ts
 * @description Timing contract: one pending event, pause preserves the remainder,
 * dispose cancels everything, and effects are forwarded without executing them.
 */

import { describe, it, expect, vi } from 'vitest';
import { SessionRuntime } from '../core/session/session-runtime';
import { gaborMachine, type GaborContext } from '../core/fsm/gabor.machine';
import type { ClockPort } from '../ports/clock.port';

interface FakeTimer {
    at: number;
    callback: () => void;
}

class FakeClock implements ClockPort {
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

const context: GaborContext = { flashMs: 200, static: false, autoAdvance: false, milestone: 'none' };

function createRuntime(overrides: Partial<GaborContext> = {}) {
    const clock = new FakeClock();
    const onEffect = vi.fn();
    const onTransition = vi.fn();
    const runtime = new SessionRuntime({
        machine: gaborMachine,
        context: () => ({ ...context, ...overrides }),
        clock,
        onEffect,
        onTransition,
    });
    return { clock, runtime, onEffect, onTransition };
}

describe('session runtime', () => {
    it('runs the cue delay and the exposure delay in order', () => {
        const { clock, runtime } = createRuntime();

        runtime.dispatch('START');
        expect(runtime.state).toBe('cueing');

        clock.advance(179);
        expect(runtime.state).toBe('cueing');

        clock.advance(1);
        expect(runtime.state).toBe('exposing');

        clock.advance(199);
        expect(runtime.state).toBe('exposing');

        clock.advance(1);
        expect(runtime.state).toBe('awaiting');
    });

    it('freezes the pending event while paused and keeps the remaining delay', () => {
        const { clock, runtime } = createRuntime();

        runtime.dispatch('START');
        clock.advance(100);
        runtime.pause();
        clock.advance(5000);
        expect(runtime.state).toBe('cueing');

        runtime.resume();
        clock.advance(79);
        expect(runtime.state).toBe('cueing');
        clock.advance(1);
        expect(runtime.state).toBe('exposing');
    });

    it('ignores events while paused', () => {
        const { runtime } = createRuntime();
        runtime.pause();
        runtime.dispatch('START');
        expect(runtime.state).toBe('idle');
    });

    it('dispose cancels the pending callback and makes the runtime inert', () => {
        const { clock, runtime } = createRuntime();

        runtime.dispatch('START');
        runtime.dispose();
        clock.advance(5000);

        expect(runtime.state).toBe('cueing');
        expect(clock.pendingCount).toBe(0);

        runtime.dispatch('ANSWER');
        expect(runtime.state).toBe('cueing');
    });

    it('cancelScheduled stops the pending callback', () => {
        const { clock, runtime } = createRuntime();

        runtime.dispatch('START');
        clock.advance(100);
        runtime.dispatch('ABORT');
        clock.advance(5000);

        expect(runtime.state).toBe('idle');
        expect(clock.pendingCount).toBe(0);
    });

    it('forwards all effects except scheduling', () => {
        const { runtime, onEffect } = createRuntime();

        runtime.dispatch('START');
        expect(onEffect).toHaveBeenCalledWith({ type: 'play', cue: 'cue' });
        expect(onEffect).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'schedule' }));
    });

    it('reports accepted transitions only', () => {
        const { runtime, onTransition } = createRuntime();

        runtime.dispatch('ANSWER');
        expect(onTransition).not.toHaveBeenCalled();

        runtime.dispatch('START');
        expect(onTransition).toHaveBeenCalledWith('cueing', 'START');
    });
});
