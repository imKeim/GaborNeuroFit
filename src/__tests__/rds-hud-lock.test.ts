/**
 * @file rds-hud-lock.test.ts
 * @description The RDS cue ends at 180 ms when the new field appears, but the
 * top-bar lock fades over 300 ms. The onset hold keeps the system controls locked
 * for 420 ms from START (Gabor level-1 cue + exposure) so the gray fade finishes
 * and settles before they unlock, and drops it at once when the trial changes.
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

const SETTINGS = {
    version: 2,
    system: { mode: 'rds', lang: 'en', muted: true, monoAudio: false },
    hardware: { anaglyph: true },
    gabor: { preset: 'occlusion', timerLimitMinutes: 0, sessionLimit: 0, autoAdvance: false },
    rds: { autoAdvance: false, sessionLimit: 0 },
};

async function boot() {
    vi.resetModules();
    localStorageMock.clear();
    localStorageMock.setItem('gnf.settings.v2', JSON.stringify(SETTINGS));
    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useSession } = await import('../app/useSession');
    return useSession();
}

describe('RDS HUD onset lock', () => {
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

    it('keeps the system buttons locked into awaiting until 420 ms from START', async () => {
        const session = await boot();
        expect(session.hud.value.pause.disabled).toBe(false);

        session.primary();
        expect(session.snapshot.value.phase).toBe('cueing');
        expect(session.hud.value.pause.disabled).toBe(true);

        vi.advanceTimersByTime(190);
        expect(session.snapshot.value.phase).toBe('awaiting');
        expect(session.hud.value.pause.disabled).toBe(true);
        expect(session.hud.value.settings.disabled).toBe(true);
        expect(session.hud.value.stats.disabled).toBe(true);
        expect(session.hud.value.info.disabled).toBe(true);

        vi.advanceTimersByTime(220);
        expect(session.hud.value.pause.disabled).toBe(true);
        vi.advanceTimersByTime(10);
        expect(session.hud.value.pause.disabled).toBe(false);
        expect(session.hud.value.settings.disabled).toBe(false);
        expect(session.hud.value.stats.disabled).toBe(false);
        expect(session.hud.value.info.disabled).toBe(false);
    });

    it('drops the hold immediately when the mode changes', async () => {
        const session = await boot();
        session.primary();
        vi.advanceTimersByTime(190);
        expect(session.snapshot.value.phase).toBe('awaiting');
        expect(session.hud.value.pause.disabled).toBe(true);

        session.setMode('gabor');
        expect(session.snapshot.value.phase).toBe('idle');
        expect(session.hud.value.pause.disabled).toBe(false);
    });
});
