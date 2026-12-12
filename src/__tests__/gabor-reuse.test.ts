/**
 * @file gabor-reuse.test.ts
 * @description A re-flashed trial keeps its patch on purpose: the primary action
 * on `awaiting` sets `reuseStimulus`, so the same orientation is shown again.
 * The flag used to leak past the accepted answer, and every auto-advanced trial
 * of the block re-used the same orientation (41° → 41° → 41° …). The answer must
 * clear it so the next trial re-rolls.
 *
 * The render port is a no-op without an arena, so the whole machine runs
 * headless here; the browser clock is the only thing that needs faking.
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

/** Storage object of the restored shell; absent keys mean clinical defaults. */
const SETTINGS = {
    version: 2,
    system: { mode: 'gabor' as string, lang: 'en' as string, muted: true, monoAudio: false },
    hardware: { anaglyph: true },
    gabor: { preset: 'occlusion' as string, timerLimitMinutes: 0 },
};

/** The facade is created once per module instance, so every test gets a fresh graph. */
async function boot(settings: Record<string, unknown> = SETTINGS) {
    vi.resetModules();
    localStorageMock.clear();
    localStorageMock.setItem('gnf.settings.v2', JSON.stringify(settings));

    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useSession } = await import('../app/useSession');
    return useSession();
}

/** Quarter of a second of cue + the level-1 adaptive flash, on the fake clock. */
const OPEN_TRIAL_MS = 180 + 240;
/** Feedback + auto-advance + cue + flash: the next trial is answerable again. */
const NEXT_TRIAL_MS = 300 + 900 + 180 + 240;

/** Current Gabor snapshot; the test only ever runs in Gabor mode. */
function gabor(session: Awaited<ReturnType<typeof boot>>) {
    const snapshot = session.snapshot.value;
    if (snapshot.mode !== 'gabor') throw new Error(`expected a Gabor snapshot, got ${snapshot.mode}`);
    return snapshot;
}

describe('gabor stimulus reuse', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('re-rolls the orientation on the trial after a re-flashed one', async () => {
        const session = await boot();

        session.primary();
        vi.advanceTimersByTime(OPEN_TRIAL_MS);

        const first = gabor(session).angleDeg;
        expect(gabor(session).phase).toBe('awaiting');

        // Re-Flash: the same patch must be shown again for this trial.
        session.primary();
        vi.advanceTimersByTime(OPEN_TRIAL_MS);
        expect(gabor(session).phase).toBe('awaiting');
        expect(gabor(session).angleDeg).toBe(first);

        const angles = [first];
        for (let trial = 0; trial < 5; trial += 1) {
            session.answer('left');
            vi.advanceTimersByTime(NEXT_TRIAL_MS);
            expect(gabor(session).phase).toBe('awaiting');
            angles.push(gabor(session).angleDeg);
        }

        // On the buggy tree every angle equals the re-flashed one: the set has size 1.
        expect(new Set(angles).size).toBeGreaterThan(1);
    });
});
