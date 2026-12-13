/**
 * @file timer.test.ts
 * @description Timing contract of the clinical fatigue timer on a fake clock:
 * it starts once, ticks once per second, freezes the remainder while the gate is
 * paused by pushing the deadline forward, and stops itself before announcing the
 * expiry exactly once. The close sequence stays with `mechanics.ts`; here only
 * `onExpired` is observed.
 */

import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { DEFAULT_SETTINGS, type SettingsV2 } from '../core/settings/schema';
import type { SessionGate } from '../core/session/session-gate';
import { createSessionTimer } from '../app/session/timer';
import { FakeClock } from './support/fake-clock';

function setup(limitMinutes = 1) {
    const clock = new FakeClock();
    const settings = ref<SettingsV2>(structuredClone(DEFAULT_SETTINGS));
    settings.value.gabor.timerLimitMinutes = limitMinutes;
    let gate: SessionGate = 'running';
    const onExpired = vi.fn();

    const timer = createSessionTimer({ clock, settings, gate: () => gate, onExpired });

    return {
        clock,
        settings,
        timer,
        onExpired,
        setGate(next: SessionGate): void {
            gate = next;
        },
    };
}

describe('session fatigue timer', () => {
    describe('start guard', () => {
        it('stays idle when the limit is zero', () => {
            const { clock, timer, onExpired } = setup(0);

            timer.startIfNeeded();
            expect(timer.isRunning()).toBe(false);
            expect(clock.pendingCount).toBe(0);

            clock.advance(60_000);
            expect(timer.remaining.value).toBe(0);
            expect(onExpired).not.toHaveBeenCalled();
        });

        it('ignores a second start and keeps the original deadline', () => {
            const { clock, timer } = setup();

            timer.startIfNeeded();
            timer.startIfNeeded();
            expect(clock.pendingCount).toBe(1);

            clock.advance(1000);
            expect(timer.remaining.value).toBe(59);

            timer.startIfNeeded();
            clock.advance(1000);
            expect(timer.remaining.value).toBe(58);
        });

        it('never starts on a completed block', () => {
            const { clock, timer, setGate } = setup();

            setGate('completed');
            timer.startIfNeeded();

            expect(timer.isRunning()).toBe(false);
            expect(clock.pendingCount).toBe(0);
        });
    });

    describe('tick', () => {
        it('spends one second per tick', () => {
            const { clock, timer } = setup();

            timer.startIfNeeded();
            expect(timer.remaining.value).toBe(60);
            expect(clock.pendingCount).toBe(1);

            clock.advance(999);
            expect(timer.remaining.value).toBe(60);

            clock.advance(1);
            expect(timer.remaining.value).toBe(59);
            expect(clock.pendingCount).toBe(1);

            clock.advance(1000);
            expect(timer.remaining.value).toBe(58);
        });

        it('freezes the remainder while paused and shifts the deadline', () => {
            const { clock, timer, setGate } = setup();

            timer.startIfNeeded();
            clock.advance(5000);
            expect(timer.remaining.value).toBe(55);

            setGate('paused');
            clock.advance(10_000);
            expect(timer.remaining.value).toBe(55);
            expect(clock.pendingCount).toBe(1);

            setGate('running');
            clock.advance(1000);
            expect(timer.remaining.value).toBe(54);
        });

        it('cannot expire while paused on the last second', () => {
            const { clock, timer, onExpired, setGate } = setup();

            timer.startIfNeeded();
            clock.advance(59_000);
            expect(timer.remaining.value).toBe(1);

            setGate('paused');
            clock.advance(5000);
            expect(timer.remaining.value).toBe(1);
            expect(onExpired).not.toHaveBeenCalled();
            expect(timer.isRunning()).toBe(true);
        });
    });

    describe('expiry', () => {
        it('stops itself and calls onExpired exactly once', () => {
            const { clock, timer, onExpired } = setup();

            timer.startIfNeeded();
            clock.advance(59_000);
            expect(timer.remaining.value).toBe(1);
            expect(onExpired).not.toHaveBeenCalled();

            clock.advance(1000);
            expect(timer.remaining.value).toBe(0);
            expect(onExpired).toHaveBeenCalledTimes(1);
            expect(timer.isRunning()).toBe(false);
            expect(clock.pendingCount).toBe(0);

            clock.advance(60_000);
            expect(onExpired).toHaveBeenCalledTimes(1);
        });
    });

    describe('settings sync', () => {
        it('follows the new limit while idle', () => {
            const { settings, timer } = setup();

            settings.value = {
                ...settings.value,
                gabor: { ...settings.value.gabor, timerLimitMinutes: 3 },
            };
            timer.syncWithSettings(settings.value);

            expect(timer.remaining.value).toBe(180);
        });

        it('keeps the running remainder', () => {
            const { clock, settings, timer } = setup();

            timer.startIfNeeded();
            clock.advance(1000);
            expect(timer.remaining.value).toBe(59);

            settings.value = {
                ...settings.value,
                gabor: { ...settings.value.gabor, timerLimitMinutes: 3 },
            };
            timer.syncWithSettings(settings.value);

            expect(timer.remaining.value).toBe(59);
        });
    });

    describe('stop', () => {
        it('cancels the pending tick and keeps the remainder', () => {
            const { clock, timer, onExpired } = setup();

            timer.startIfNeeded();
            expect(clock.pendingCount).toBe(1);

            timer.stop();
            expect(timer.isRunning()).toBe(false);
            expect(clock.pendingCount).toBe(0);

            clock.advance(60_000);
            expect(timer.remaining.value).toBe(60);
            expect(onExpired).not.toHaveBeenCalled();
        });
    });
});
