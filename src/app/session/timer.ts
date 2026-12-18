/**
 * @file timer.ts
 * @description The clinical fatigue timer of the shell. It owns the remaining
 * seconds, the running flag, the deadline and the one-second tick, so the
 * mechanics module keeps only the expiry sequence that follows a close.
 *
 * The timer counts active foveation time: while the gate is `paused` every tick
 * pushes the deadline forward instead of spending the remainder, and a completed
 * block can never start it again. On expiry the timer stops itself first and then
 * calls `onExpired()` once; the sequence (`completed`, `completionReason`,
 * `arena.stopLoop()`, `driver.pause()`, `arena.renderIdle()`, the gold cue) stays
 * with the owner, because it touches the runtime and the ports.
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
    isRunning(): boolean;
    startIfNeeded(): void;
    stop(): void;
    syncWithSettings(next: SettingsV2): void;
}

export function createSessionTimer({ clock, settings, gate, onExpired }: SessionTimerDeps): SessionTimer {
    const remaining = ref(settings.value.gabor.timerLimitMinutes * 60);
    let timerRunning = false;
    let timerEndAt = 0;
    let timerHandle = 0;

    /** Clinical fatigue protocol: counts active foveation time, freezes while paused. */
    function startTimerIfNeeded(): void {
        const limit = settings.value.gabor.timerLimitMinutes;
        if (limit <= 0 || timerRunning || gate() === 'completed') return;
        if (remaining.value <= 0) remaining.value = limit * 60;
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
            onExpired();
            return;
        }

        scheduleTimerTick();
    }

    function stopTimer(): void {
        timerRunning = false;
        if (timerHandle !== 0) {
            clock.clearTimeout(timerHandle);
            timerHandle = 0;
        }
    }

    function isTimerRunning(): boolean {
        return timerRunning;
    }

    /** Former `updateSettings` line: an idle timer follows the new limit at once. */
    function syncTimerWithSettings(next: SettingsV2): void {
        if (!timerRunning) remaining.value = next.gabor.timerLimitMinutes * 60;
    }

    return {
        remaining,
        isRunning: isTimerRunning,
        startIfNeeded: startTimerIfNeeded,
        stop: stopTimer,
        syncWithSettings: syncTimerWithSettings,
    };
}
