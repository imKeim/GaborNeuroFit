/**
 * @file timer.ts
 * @description The clinical fatigue timer of the shell. It owns the remaining
 * seconds, the active switch, the deadline and the one-second tick, so the
 * mechanics module keeps only the expiry sequence that follows a close.
 *
 * The timer is now controlled explicitly from the top-bar capsule: pressing play
 * turns the active switch on, pressing pause freezes the countdown, and reset
 * restores the full duration and pauses. While the shell gate is `paused` every
 * tick pushes the deadline forward instead of spending the remainder; a completed
 * block can never start it again. On expiry the timer stops itself first and then
 * calls `onExpired()` once.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { ref, type Ref } from 'vue';
import type { ClockPort } from '../../ports/clock.port';
import type { SettingsV2 } from '../../core/settings/schema';
import type { SessionGate } from '../../core/session/session-gate';

export interface SessionTimerDeps {
    readonly clock: ClockPort;
    readonly settings: Ref<SettingsV2>;
    /** The one lifecycle gate, resolved at call time. */
    readonly gate: () => SessionGate;
    /** Expiry sequence of the owner; called once, after the timer stopped itself. */
    readonly onExpired: () => void;
}

export interface SessionTimer {
    remaining: Ref<number>;
    /** User-facing switch of the top-bar capsule: true while the countdown is live. */
    active: Ref<boolean>;
    isRunning(): boolean;
    startIfNeeded(): void;
    stop(): void;
    toggle(): void;
    reset(): void;
    syncWithSettings(next: SettingsV2): void;
}

export function createSessionTimer({ clock, settings, gate, onExpired }: SessionTimerDeps): SessionTimer {
    const initialLimit = settings.value.gabor.timerLimitMinutes > 0 ? settings.value.gabor.timerLimitMinutes : 10;
    const remaining = ref(initialLimit * 60);
    const active = ref(false);
    let configuredLimit = initialLimit;
    let timerRunning = false;
    let timerEndAt = 0;
    let timerHandle = 0;

    function clearHandle(): void {
        if (timerHandle !== 0) {
            clock.clearTimeout(timerHandle);
            timerHandle = 0;
        }
    }

    function stopTimer(): void {
        timerRunning = false;
        clearHandle();
    }

    /** Clinical fatigue protocol: counts active foveation time, freezes while paused. */
    function beginTick(): void {
        if (timerRunning || gate() === 'completed') return;
        if (remaining.value <= 0) remaining.value = configuredLimit * 60;
        active.value = true;
        timerRunning = true;
        timerEndAt = clock.now() + remaining.value * 1000;
        scheduleTimerTick();
    }

    function scheduleTimerTick(): void {
        if (timerHandle !== 0) return;
        timerHandle = clock.setTimeout(timerTick, 1000);
    }

    function timerTick(): void {
        timerHandle = 0;
        if (!timerRunning) return;

        if (gate() === 'paused') {
            timerEndAt += 1000;
            scheduleTimerTick();
            return;
        }

        remaining.value = Math.max(0, Math.round((timerEndAt - clock.now()) / 1000));

        if (remaining.value <= 0) {
            stopTimer();
            active.value = false;
            onExpired();
            return;
        }

        scheduleTimerTick();
    }

    function startTimerIfNeeded(): void {
        if (active.value && !timerRunning) beginTick();
    }

    function toggleTimer(): void {
        if (active.value) {
            stopTimer();
            active.value = false;
            return;
        }
        beginTick();
    }

    function resetTimer(): void {
        stopTimer();
        active.value = false;
        remaining.value = configuredLimit * 60;
    }

    function stop(): void {
        stopTimer();
        active.value = false;
    }

    function isTimerRunning(): boolean {
        return timerRunning;
    }

    /** Changing the configured duration restores the full time and pauses the timer. */
    function syncTimerWithSettings(next: SettingsV2): void {
        const nextLimit = next.gabor.timerLimitMinutes > 0 ? next.gabor.timerLimitMinutes : configuredLimit;
        if (nextLimit === configuredLimit) return;
        configuredLimit = nextLimit;
        stopTimer();
        active.value = false;
        remaining.value = nextLimit * 60;
    }

    return {
        remaining,
        active,
        isRunning: isTimerRunning,
        startIfNeeded: startTimerIfNeeded,
        stop,
        toggle: toggleTimer,
        reset: resetTimer,
        syncWithSettings: syncTimerWithSettings,
    };
}
