/**
 * @file session-runtime.ts
 * @description Executes a machine and owns its clocks. One pending scheduled event
 * per runtime, pause preserves the remaining delay, dispose cancels everything.
 *
 * The runtime interprets `schedule` and `cancelScheduled` itself and forwards every
 * other effect to the injected handler (audio, rendering, persistence).
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { ClockPort } from '../../ports/clock.port';
import type { Effect } from '../fsm/effects';
import { reduce, type MachineDef } from '../fsm/machine';

export interface SessionRuntimeOptions<S extends string, E extends string, C> {
    readonly machine: MachineDef<S, E, C>;
    /** Reads the current machine context (settings, derived distances, milestones). */
    readonly context: () => C;
    readonly clock: ClockPort;
    /** Receives every effect except scheduling, which the runtime owns. */
    readonly onEffect?: (effect: Effect) => void;
    /** Receives every accepted transition; blocked events are not reported. */
    readonly onTransition?: (state: S, event: E) => void;
}

interface PendingTimer {
    readonly event: string;
    readonly delayMs: number;
    readonly startedAt: number;
    timerId: number;
}

export class SessionRuntime<S extends string, E extends string, C> {
    private current: S;
    private pending: PendingTimer | null = null;
    private paused = false;
    private disposed = false;

    constructor(private readonly options: SessionRuntimeOptions<S, E, C>) {
        this.current = options.machine.initial;
    }

    get state(): S {
        return this.current;
    }

    get isPaused(): boolean {
        return this.paused;
    }

    /** Dispatches one event through the machine. Ignored while paused or disposed. */
    dispatch(event: E): void {
        if (this.disposed || this.paused) return;

        const result = reduce(this.options.machine, this.current, event, this.options.context());

        if (result.blocked) return;

        this.current = result.state;
        this.options.onTransition?.(result.state, event);

        for (const effect of result.effects) {
            if (effect.type === 'schedule') {
                this.arm({
                    event: effect.event,
                    delayMs: effect.delayMs,
                    startedAt: this.options.clock.now(),
                    timerId: 0,
                });
            } else if (effect.type === 'cancelScheduled') {
                this.disarm();
            } else {
                this.options.onEffect?.(effect);
            }
        }
    }

    /** Freezes the pending scheduled event, keeping the remaining delay. */
    pause(): void {
        if (this.disposed || this.paused) return;
        this.paused = true;

        if (!this.pending) return;

        const elapsed = this.options.clock.now() - this.pending.startedAt;
        const remaining = Math.max(0, this.pending.delayMs - elapsed);
        this.options.clock.clearTimeout(this.pending.timerId);
        this.pending = { ...this.pending, delayMs: remaining, startedAt: 0, timerId: 0 };
    }

    /** Resumes the pending event with the delay it had left. */
    resume(): void {
        if (this.disposed || !this.paused) return;
        this.paused = false;

        if (!this.pending) return;

        this.arm({
            event: this.pending.event,
            delayMs: this.pending.delayMs,
            startedAt: this.options.clock.now(),
            timerId: 0,
        });
    }

    /** Cancels the pending timer and makes the runtime inert. */
    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.disarm();
    }

    private arm(next: PendingTimer): void {
        this.disarm();

        if (this.paused || this.disposed) {
            this.pending = next;
            return;
        }

        const event = next.event as E;
        const timerId = this.options.clock.setTimeout(() => {
            this.pending = null;
            this.dispatch(event);
        }, next.delayMs);

        this.pending = { ...next, timerId };
    }

    private disarm(): void {
        if (this.pending && this.pending.timerId !== 0) {
            this.options.clock.clearTimeout(this.pending.timerId);
        }
        this.pending = null;
    }
}

