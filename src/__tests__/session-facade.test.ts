/**
 * @file session-facade.test.ts
 * @description Live-session identity of the reactive shell. `main:Store` kept one
 * `sessionId` per therapy block and rotated it on a reset or a mode/preset change,
 * so every answer of one block UPSERTed the same history row. The facade must do
 * the same, and the dashboard's "reset progress" must leave no attempt behind.
 *
 * The render port is a no-op without an arena, so the whole machine runs headless
 * here; the browser clock is the only thing that needs faking.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { SessionCore } from '../core/types/sessions';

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
type FacadeWithReset = Facade & { resetSessionProgress(): void };

/** Quarter of a second of cue + the level-1 adaptive flash, on the fake clock. */
const OPEN_TRIAL_MS = 180 + 240;
/** Feedback + auto-advance + cue + flash: the next trial is answerable again. */
const NEXT_TRIAL_MS = 300 + 900 + 180 + 240;

function storedSessions(): SessionCore[] {
    return JSON.parse(localStorageMock.getItem('gabor_db_sessions') ?? '[]') as SessionCore[];
}

/** Answered trials of the live block; the synoptophore keeps no counter. */
function answered(session: Facade): number {
    const current = session.snapshot.value;
    return current.mode === 'synoptophore' ? 0 : current.total;
}

/** One stored record with the counters the assertions read. */
function totals(row: SessionCore): number | undefined {
    return (row as SessionCore & { total?: number }).total;
}

describe('session facade: one history row per live session', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('accumulates two answers of one block into a single row', async () => {
        const session = await boot();

        session.primary();
        vi.advanceTimersByTime(OPEN_TRIAL_MS);
        session.answer('left');
        expect(answered(session)).toBe(1);

        vi.advanceTimersByTime(NEXT_TRIAL_MS);
        session.answer('right');
        expect(answered(session)).toBe(2);

        const rows = storedSessions();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ total: 2, protocol: 'occlusion' });
    });

    it('rotates the id when the mode changes', async () => {
        const session = await boot();

        session.primary();
        vi.advanceTimersByTime(OPEN_TRIAL_MS);
        session.answer('left');
        const first = storedSessions()[0].id;

        // The stereogram machine starts fresh, and so does the session it writes.
        session.setMode('rds');
        session.primary();
        vi.advanceTimersByTime(180);
        session.answer('left');

        const rows = storedSessions();
        expect(rows).toHaveLength(2);
        expect(rows[0].id).toBe(first);
        expect(rows[1].protocol).toBe('rds');
        expect(rows[1].id).not.toBe(first);
    });

    /**
     * `saveSession` receives ratios and multiplies both fields by 100 (the CSV import
     * already does this). Passing percentages from the live game stored contrast
     * 2300 and balance 3000, and the dashboard chart drew an impossible 1970% axis.
     */
    it('stores the live Gabor contrast and balance as percentages, once', async () => {
        const session = await boot();

        session.primary();
        vi.advanceTimersByTime(OPEN_TRIAL_MS);
        session.answer('left');

        const [row] = storedSessions() as (SessionCore & { contrast?: number; balance?: number })[];
        expect(row.contrast).toBeGreaterThan(0);
        expect(row.contrast).toBeLessThanOrEqual(100);
        expect(row.balance).toBeGreaterThanOrEqual(10);
        expect(row.balance).toBeLessThanOrEqual(100);
    });

    it('stores the RDS and synoptophore balance as percentages, once', async () => {
        const session = await boot();

        session.setMode('rds');
        session.primary();
        vi.advanceTimersByTime(180);
        session.answer('left');

        session.setMode('synoptophore');
        session.primary();
        session.moveTarget(8, 0);
        session.primary();
        vi.advanceTimersByTime(8 * 2500 + 10);

        const rows = storedSessions() as (SessionCore & { balance?: number })[];
        expect(rows.map((row) => row.protocol).sort()).toEqual(['rds', 'synoptophore']);
        for (const row of rows) {
            expect(row.balance).toBeGreaterThanOrEqual(10);
            expect(row.balance).toBeLessThanOrEqual(100);
        }
    });
});

describe('session facade: dashboard reset', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('clears the counters and starts a new block for the next patient', async () => {
        const session = (await boot()) as FacadeWithReset;

        session.primary();
        vi.advanceTimersByTime(OPEN_TRIAL_MS);
        session.answer('left');
        expect(answered(session)).toBe(1);
        const firstId = storedSessions()[0].id;

        session.resetSessionProgress();

        expect(answered(session)).toBe(0);
        expect(session.snapshot.value.phase).toBe('idle');
        expect(session.snapshot.value.paused).toBe(false);

        session.primary();
        vi.advanceTimersByTime(OPEN_TRIAL_MS);
        session.answer('left');

        const rows = storedSessions();
        // The first block keeps its row; the new one is a separate session, never a
        // continuation of the patient that was on screen before the switch.
        expect(rows).toHaveLength(2);
        expect(rows[0].id).toBe(firstId);
        expect(totals(rows[0])).toBe(1);
        expect(rows[1].id).not.toBe(firstId);
        expect(totals(rows[1])).toBe(1);
    });

    it('is a no-op when nothing has been tried', async () => {
        const session = (await boot()) as FacadeWithReset;

        session.resetSessionProgress();

        expect(answered(session)).toBe(0);
        expect(session.snapshot.value.phase).toBe('idle');
        expect(storedSessions()).toHaveLength(0);
    });
});
