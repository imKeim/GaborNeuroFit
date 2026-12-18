/**
 * @file timer.test.ts
 * @description Timing contract of the clinical fatigue timer on a fake clock:
 * it starts paused, the top-bar toggle starts/pauses it, ticks once per second,
 * freezes the remainder while the gate is paused by pushing the deadline forward,
 * reset restores the full configured duration and pauses, and expiry stops itself
 * before announcing the close exactly once. The close sequence stays with
 * `mechanics.ts`; here only `onExpired` is observed.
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
        it('starts paused at the configured duration and starts only on toggle', () => {
            const { clock, timer, onExpired } = setup(2);

            expect(timer.active.value).toBe(false);
            expect(timer.remaining.value).toBe(120);
            expect(timer.isRunning()).toBe(false);
            expect(clock.pendingCount).toBe(0);

            clock.advance(60_000);
            expect(timer.remaining.value).toBe(120);
            expect(onExpired).not.toHaveBeenCalled();

            timer.toggle();
            expect(timer.active.value).toBe(true);
            expect(timer.isRunning()).toBe(true);
            expect(clock.pendingCount).toBe(1);
        });

        it('ignores a second start and keeps the original deadline', () => {
            const { clock, timer } = setup();

            timer.toggle();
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
            timer.toggle();

            expect(timer.active.value).toBe(false);
            expect(timer.isRunning()).toBe(false);
            expect(clock.pendingCount).toBe(0);
        });

        it('keeps the last configured duration when a zero limit is supplied by a legacy fixture', () => {
            const { timer } = setup(0);

            expect(timer.remaining.value).toBe(600);
            timer.toggle();
            expect(timer.active.value).toBe(true);
        });
    });

    describe('toggle and reset', () => {
        it('pauses without losing the remainder and resumes from it', () => {
            const { clock, timer } = setup();

            timer.toggle();
            clock.advance(5000);
            expect(timer.remaining.value).toBe(55);

            timer.toggle();
            expect(timer.active.value).toBe(false);
            expect(timer.isRunning()).toBe(false);
            clock.advance(10_000);
            expect(timer.remaining.value).toBe(55);

            timer.toggle();
            expect(timer.active.value).toBe(true);
            clock.advance(1000);
            expect(timer.remaining.value).toBe(54);
        });

        it('reset restores the full duration and pauses', () => {
            const { clock, timer } = setup(2);

            timer.toggle();
            clock.advance(10_000);
            expect(timer.remaining.value).toBe(110);

            timer.reset();
            expect(timer.remaining.value).toBe(120);
            expect(timer.active.value).toBe(false);
            expect(timer.isRunning()).toBe(false);
            expect(clock.pendingCount).toBe(0);

            clock.advance(5000);
            expect(timer.remaining.value).toBe(120);
        });
    });

    describe('tick', () => {
        it('spends one second per tick', () => {
            const { clock, timer } = setup();

            timer.toggle();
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

            timer.toggle();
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

            timer.toggle();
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

            timer.toggle();
            clock.advance(59_000);
            expect(timer.remaining.value).toBe(1);
            expect(onExpired).not.toHaveBeenCalled();

            clock.advance(1000);
            expect(timer.remaining.value).toBe(0);
            expect(onExpired).toHaveBeenCalledTimes(1);
            expect(timer.isRunning()).toBe(false);
            expect(timer.active.value).toBe(false);
            expect(clock.pendingCount).toBe(0);

            clock.advance(60_000);
            expect(onExpired).toHaveBeenCalledTimes(1);
        });

        it('play after expiry restarts from the full duration', () => {
            const { clock, timer } = setup();

            timer.toggle();
            clock.advance(60_000);
            expect(timer.remaining.value).toBe(0);
            expect(timer.active.value).toBe(false);

            timer.toggle();
            expect(timer.active.value).toBe(true);
            expect(timer.remaining.value).toBe(60);
            clock.advance(1000);
            expect(timer.remaining.value).toBe(59);
        });
    });

    describe('settings sync', () => {
        it('follows a new duration while idle', () => {
            const { settings, timer } = setup();

            settings.value = {
                ...settings.value,
                gabor: { ...settings.value.gabor, timerLimitMinutes: 3 },
            };
            timer.syncWithSettings(settings.value);

            expect(timer.remaining.value).toBe(180);
            expect(timer.active.value).toBe(false);
        });

        it('a new duration resets a running countdown to the new full value and pauses it', () => {
            const { clock, settings, timer } = setup();

            timer.toggle();
            clock.advance(1000);
            expect(timer.remaining.value).toBe(59);

            settings.value = {
                ...settings.value,
                gabor: { ...settings.value.gabor, timerLimitMinutes: 3 },
            };
            timer.syncWithSettings(settings.value);

            expect(timer.remaining.value).toBe(180);
            expect(timer.active.value).toBe(false);
            expect(timer.isRunning()).toBe(false);
            expect(clock.pendingCount).toBe(0);
        });

        it('an unrelated settings change keeps the running remainder', () => {
            const { clock, settings, timer } = setup();

            timer.toggle();
            clock.advance(1000);
            expect(timer.remaining.value).toBe(59);

            settings.value = {
                ...settings.value,
                system: { ...settings.value.system, muted: true },
            };
            timer.syncWithSettings(settings.value);

            expect(timer.remaining.value).toBe(59);
            expect(timer.active.value).toBe(true);
            expect(timer.isRunning()).toBe(true);
        });
    });

    describe('stop', () => {
        it('cancels the pending tick and keeps the remainder', () => {
            const { clock, timer } = setup();

            timer.toggle();
            expect(clock.pendingCount).toBe(1);

            timer.stop();
            expect(timer.isRunning()).toBe(false);
            expect(timer.active.value).toBe(false);
            expect(clock.pendingCount).toBe(0);

            clock.advance(60_000);
            expect(timer.remaining.value).toBe(60);
        });
    });
});
