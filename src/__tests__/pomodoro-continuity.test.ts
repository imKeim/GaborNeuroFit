/**
 * @file pomodoro-continuity.test.ts
 * @description The Pomodoro timer is an independent top-bar focus timer, not a
 * property of a training block: finishing or resetting a block, changing the mode,
 * the protocol or the profile must not reset or stop it. Only the capsule controls,
 * a duration change and the expiry itself move it.
 *
 * The render port is a no-op without an arena, so the machines run headless here;
 * the browser clock is the only thing that needs faking.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const localStorageMock = (() => {
    let store: Record<string, string> = {};
    return {
        getItem: vi.fn((key: string) => store[key] || null),
        setItem: vi.fn((key: string, value: string) => {
            store[key] = value.toString();
        }),
        removeItem: vi.fn((key: string) => {
            delete store[key];
        }),
        clear: vi.fn(() => {
            store = {};
        }),
    };
})();

const BASE = {
    version: 2,
    system: { mode: 'gabor', lang: 'en', muted: true, monoAudio: false },
    hardware: { anaglyph: true },
    gabor: { preset: 'occlusion', timerLimitMinutes: 0, autoAdvance: false, sessionLimit: 0 },
    rds: { autoAdvance: false, sessionLimit: 0 },
    synop: { pullSpeed: 1000 },
};

type SettingsOverrides = {
    mode?: 'gabor' | 'rds' | 'synoptophore';
    gabor?: Record<string, unknown>;
    rds?: Record<string, unknown>;
    synop?: Record<string, unknown>;
};

function settingsTree(overrides: SettingsOverrides = {}): Record<string, unknown> {
    const tree = structuredClone(BASE) as Record<string, unknown>;
    const system = tree.system as Record<string, unknown>;
    if (overrides.mode) system.mode = overrides.mode;
    if (overrides.gabor) Object.assign(tree.gabor as Record<string, unknown>, overrides.gabor);
    if (overrides.rds) Object.assign(tree.rds as Record<string, unknown>, overrides.rds);
    if (overrides.synop) Object.assign(tree.synop as Record<string, unknown>, overrides.synop);
    return tree;
}

async function boot(overrides: SettingsOverrides = {}) {
    vi.resetModules();
    localStorageMock.clear();
    localStorageMock.setItem('gnf.settings.v2', JSON.stringify(settingsTree(overrides)));

    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useSession } = await import('../app/useSession');
    return useSession();
}

describe('Pomodoro continuity: a block reset never resets or stops the timer', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('Gabor: keeps running through a trial, the daily limit and Reset Session', async () => {
        const session = await boot({ gabor: { timerLimitMinutes: 1, sessionLimit: 1 } });
        session.toggleTimer();
        expect(session.timerRemaining.value).toBe(60);
        vi.advanceTimersByTime(2000);
        expect(session.timerRemaining.value).toBe(58);

        session.primary();
        vi.advanceTimersByTime(500);
        expect(session.snapshot.value.phase).toBe('awaiting');
        expect(session.timerRemaining.value).toBe(58);

        session.answer('left');
        vi.advanceTimersByTime(500);
        expect(session.snapshot.value.gate).toBe('completed');
        expect(session.completionReason.value).toBe('limit');
        expect(session.timerActive.value).toBe(true);
        expect(session.timerRemaining.value).toBe(57);

        session.primary();
        expect(session.snapshot.value.gate).toBe('running');
        expect(session.snapshot.value.phase).toBe('idle');
        expect(session.timerActive.value).toBe(true);
        expect(session.timerRemaining.value).toBe(57);

        vi.advanceTimersByTime(1000);
        expect(session.timerRemaining.value).toBe(56);
    });

    it('RDS: keeps running through a trial, the daily limit and Reset Session', async () => {
        const session = await boot({ mode: 'rds', gabor: { timerLimitMinutes: 1 }, rds: { sessionLimit: 1 } });
        session.toggleTimer();
        vi.advanceTimersByTime(2000);
        expect(session.timerRemaining.value).toBe(58);

        session.primary();
        vi.advanceTimersByTime(200);
        expect(session.snapshot.value.phase).toBe('awaiting');

        session.answer('right');
        vi.advanceTimersByTime(300);
        expect(session.snapshot.value.gate).toBe('completed');
        expect(session.completionReason.value).toBe('limit');
        expect(session.timerActive.value).toBe(true);
        expect(session.timerRemaining.value).toBe(58);

        session.primary();
        expect(session.snapshot.value.gate).toBe('running');
        expect(session.snapshot.value.phase).toBe('idle');
        expect(session.timerActive.value).toBe(true);
        expect(session.timerRemaining.value).toBe(58);

        vi.advanceTimersByTime(1000);
        expect(session.timerRemaining.value).toBe(57);
    });

    it('synoptophore: keeps running after a won pull and Reset Session', async () => {
        const session = await boot({ mode: 'synoptophore', gabor: { timerLimitMinutes: 1 } });
        session.toggleTimer();
        vi.advanceTimersByTime(2000);
        expect(session.timerRemaining.value).toBe(58);

        session.primary();
        expect(session.snapshot.value.phase).toBe('aligning');
        session.moveTarget(3, 0);
        session.primary();
        expect(session.snapshot.value.phase).toBe('pulling');

        // Three 1 px steps at the 1000 ms test pull speed, then the completion.
        vi.advanceTimersByTime(3 * 1000 + 100);
        expect(session.snapshot.value.gate).toBe('completed');
        expect(session.timerActive.value).toBe(true);
        expect(session.timerRemaining.value).toBe(55);

        session.primary();
        expect(session.snapshot.value.gate).toBe('running');
        expect(session.snapshot.value.phase).toBe('idle');
        expect(session.timerActive.value).toBe(true);
        expect(session.timerRemaining.value).toBe(55);

        vi.advanceTimersByTime(1000);
        expect(session.timerRemaining.value).toBe(54);
    });

    it('mode switches keep the active timer and its remainder', async () => {
        const session = await boot({ gabor: { timerLimitMinutes: 1 } });
        session.toggleTimer();
        vi.advanceTimersByTime(3000);
        expect(session.timerRemaining.value).toBe(57);

        session.setMode('rds');
        expect(session.timerActive.value).toBe(true);
        expect(session.timerRemaining.value).toBe(57);
        vi.advanceTimersByTime(2000);
        expect(session.timerRemaining.value).toBe(55);

        session.setMode('synoptophore');
        expect(session.timerActive.value).toBe(true);
        expect(session.timerRemaining.value).toBe(55);
        vi.advanceTimersByTime(2000);
        expect(session.timerRemaining.value).toBe(53);

        session.setMode('gabor');
        expect(session.timerActive.value).toBe(true);
        vi.advanceTimersByTime(1000);
        expect(session.timerRemaining.value).toBe(52);
    });

    it('a protocol card change and a profile/progress reset keep the timer', async () => {
        const session = await boot({ gabor: { timerLimitMinutes: 1 } });
        session.toggleTimer();
        vi.advanceTimersByTime(3000);
        expect(session.timerRemaining.value).toBe(57);

        session.updateSettings({
            ...session.settings.value,
            gabor: {
                ...session.settings.value.gabor,
                preset: 'flicker',
                static: true,
                flicker: true,
                fusionLock: true,
            },
        });
        expect(session.timerActive.value).toBe(true);
        expect(session.timerRemaining.value).toBe(57);
        vi.advanceTimersByTime(1000);
        expect(session.timerRemaining.value).toBe(56);

        session.resetSessionProgress();
        expect(session.timerActive.value).toBe(true);
        expect(session.timerRemaining.value).toBe(56);
        vi.advanceTimersByTime(1000);
        expect(session.timerRemaining.value).toBe(55);
    });

    it('a completed block does not stop a running timer; its expiry still alerts', async () => {
        const session = await boot({ gabor: { timerLimitMinutes: 1, sessionLimit: 1 } });
        session.toggleTimer();
        session.primary();
        vi.advanceTimersByTime(500);
        session.answer('left');
        vi.advanceTimersByTime(300);
        expect(session.snapshot.value.gate).toBe('completed');
        expect(session.completionReason.value).toBe('limit');
        expect(session.timerActive.value).toBe(true);
        expect(session.timerRemaining.value).toBe(60);

        vi.advanceTimersByTime(59_200);
        expect(session.timerRemaining.value).toBe(0);
        expect(session.timerActive.value).toBe(false);
        expect(session.snapshot.value.gate).toBe('completed');
        expect(session.completionReason.value).toBe('timer');
    });
});

describe('Pomodoro continuity: explicit controls still own the timer', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('the capsule reset restores the full duration and pauses', async () => {
        const session = await boot({ gabor: { timerLimitMinutes: 1 } });
        session.toggleTimer();
        vi.advanceTimersByTime(3000);
        expect(session.timerRemaining.value).toBe(57);

        session.resetTimer();
        expect(session.timerActive.value).toBe(false);
        expect(session.timerRemaining.value).toBe(60);
        vi.advanceTimersByTime(2000);
        expect(session.timerRemaining.value).toBe(60);

        session.toggleTimer();
        expect(session.timerActive.value).toBe(true);
        vi.advanceTimersByTime(1000);
        expect(session.timerRemaining.value).toBe(59);
    });

    it('changing the duration resets the countdown to the new value and pauses', async () => {
        const session = await boot({ gabor: { timerLimitMinutes: 1 } });
        session.toggleTimer();
        vi.advanceTimersByTime(2000);
        expect(session.timerRemaining.value).toBe(58);

        session.updateSettings({
            ...session.settings.value,
            gabor: { ...session.settings.value.gabor, timerLimitMinutes: 5 },
        });
        expect(session.timerActive.value).toBe(false);
        expect(session.timerRemaining.value).toBe(300);
        vi.advanceTimersByTime(2000);
        expect(session.timerRemaining.value).toBe(300);
    });

    it('after expiry, Reset Session leaves 00:00 paused and play starts a fresh cycle', async () => {
        const session = await boot({ gabor: { timerLimitMinutes: 1 } });
        session.toggleTimer();
        vi.advanceTimersByTime(60_000);
        expect(session.timerRemaining.value).toBe(0);
        expect(session.timerActive.value).toBe(false);
        expect(session.snapshot.value.gate).toBe('completed');
        expect(session.completionReason.value).toBe('timer');

        session.primary();
        expect(session.snapshot.value.gate).toBe('running');
        expect(session.timerRemaining.value).toBe(0);
        expect(session.timerActive.value).toBe(false);

        session.toggleTimer();
        expect(session.timerActive.value).toBe(true);
        expect(session.timerRemaining.value).toBe(60);
        vi.advanceTimersByTime(1000);
        expect(session.timerRemaining.value).toBe(59);
    });
});
