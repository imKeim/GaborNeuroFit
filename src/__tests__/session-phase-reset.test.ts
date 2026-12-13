/**
 * @file session-phase-reset.test.ts
 * @description A mode switch must clear the phase refs of the outgoing modality.
 * Each driver owns a machine that starts at `idle`, but the three phase refs are
 * shared and `resetSessionState()` used to leave them untouched: the new machine
 * was idle while the snapshot still read the old modality's phase, and the Gabor
 * `primary()` has no branch for a stale `exposing`, so the Start button went dead.
 *
 * Same headless harness as `session-facade.test.ts`: fresh module graph, Pinia and
 * a localStorage mock; the browser clock is the only thing that needs faking.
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

/** Anaglyph on (RDS needs it), no fatigue timer: nothing may fire on its own. */
const SETTINGS = {
    version: 2,
    system: { mode: 'gabor' as string, lang: 'en' as string, muted: true, monoAudio: false },
    hardware: { anaglyph: true },
    gabor: { preset: 'occlusion' as string, timerLimitMinutes: 0 },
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

/** The Gabor cue before the level-1 exposure starts. */
const CUE_MS = 180;

describe('session phase reset: a mode switch clears the stale phase', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('returns the phase to idle and lets the next run start', async () => {
        const session = await boot();

        session.primary();
        vi.advanceTimersByTime(CUE_MS);
        expect(session.snapshot.value.phase).toBe('exposing');

        session.setMode('rds');
        session.setMode('gabor');

        // The new Gabor machine is idle; the ref used to keep the old `exposing`.
        expect(session.snapshot.value.phase).toBe('idle');

        session.primary();
        expect(session.snapshot.value.phase).toBe('cueing');
    });
});
