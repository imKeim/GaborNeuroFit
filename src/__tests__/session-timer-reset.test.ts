/**
 * @file session-timer-reset.test.ts
 * @description The clinical fatigue timer closes the block from whatever phase is
 * live and pauses the runtime there — it never reaches the `completed` machine
 * state. The reset button must still work: `RESET` is unknown to `aligning`, and
 * a paused runtime swallows every dispatch, so the primary action has to abort
 * the machine, clear the block and resume the runtime.
 *
 * The render port is a no-op without an arena, so the whole machine runs headless
 * here; the browser clock is the only thing that needs faking.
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

/** Storage object of the restored shell; a one-minute fatigue limit closes the block. */
const SETTINGS = {
    version: 2,
    system: { mode: 'gabor' as string, lang: 'en' as string, muted: true, monoAudio: false },
    hardware: { anaglyph: true },
    gabor: { preset: 'occlusion' as string, timerLimitMinutes: 1 },
};

/**
 * The facade is created once per module instance, so every test imports a fresh
 * module graph: Pinia and the store are reset together with it.
 */
async function boot(settings: Record<string, unknown> = SETTINGS) {
    vi.resetModules();
    localStorageMock.clear();
    localStorageMock.setItem('gnf.settings.v2', JSON.stringify(settings));

    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useSession } = await import('../app/useSession');
    return useSession();
}

type Facade = Awaited<ReturnType<typeof boot>>;

/** The synoptophore branch of the discriminated snapshot. */
function synopSnapshot(session: Facade) {
    const current = session.snapshot.value;
    if (current.mode !== 'synoptophore') throw new Error(`expected the synoptophore, got ${current.mode}`);
    return current;
}

describe('session facade: the fatigue timer does not softlock the reset', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('resets a session the timer completed mid-phase', async () => {
        const session = await boot();

        session.setMode('synoptophore');
        session.toggleTimer();
        session.primary();
        expect(session.snapshot.value.phase).toBe('aligning');

        vi.advanceTimersByTime(60_000);
        expect(session.snapshot.value.sessionCompleted).toBe(true);
        expect(session.snapshot.value.gate).toBe('completed');
        // `main` never paused the shell on the Pomodoro close: the dock must stay clickable.
        expect(session.snapshot.value.paused).toBe(false);
        // The timer closes mid-phase: the machine never reached `completed`.
        expect(session.snapshot.value.phase).toBe('aligning');

        // A finished block cannot be dragged until it is reset.
        const frozen = synopSnapshot(session).targetX;
        session.moveTarget(1, 0);
        expect(synopSnapshot(session).targetX).toBe(frozen);

        session.primary();
        expect(session.snapshot.value.sessionCompleted).toBe(false);
        expect(session.snapshot.value.paused).toBe(false);
        expect(session.snapshot.value.gate).toBe('running');
        expect(session.snapshot.value.phase).toBe('idle');

        // A reset that aborts left the runtime paused would swallow this START.
        session.primary();
        expect(session.snapshot.value.phase).toBe('aligning');
    });
});
