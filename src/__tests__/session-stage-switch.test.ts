/**
 * @file session-stage-switch.test.ts
 * @description `main@a77e82e` bound the stage pills to the live stage: choosing a
 * starting stage changed `currentLevel` at once, and choosing a starting disparity
 * changed `rdsDisparity` with the derived RDS level. The reactive shell split
 * settings from live refs; switching the pill must still reach the live block
 * without waiting for a reset or a reload.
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
    gabor: { preset: 'occlusion', timerLimitMinutes: 0, autoAdvance: true, sessionLimit: 0 },
    rds: { autoAdvance: true, sessionLimit: 0 },
};

async function boot(settings: unknown = BASE) {
    vi.resetModules();
    localStorageMock.clear();
    localStorageMock.setItem('gnf.settings.v2', JSON.stringify(settings));

    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useSession } = await import('../app/useSession');
    return useSession();
}

type Facade = Awaited<ReturnType<typeof boot>>;

function gabor(session: Facade) {
    const snapshot = session.snapshot.value;
    if (snapshot.mode !== 'gabor') throw new Error('expected a Gabor snapshot');
    return snapshot;
}

function rds(session: Facade) {
    const snapshot = session.snapshot.value;
    if (snapshot.mode !== 'rds') throw new Error('expected an RDS snapshot');
    return snapshot;
}

describe('session stage switching: settings reach the live block at once', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('switches the live Gabor stage when the starting stage changes', async () => {
        const session: Facade = await boot();
        expect(gabor(session).level).toBe(1);
        expect(session.containerLevel.value).toBe(1);

        session.updateSettings({
            ...session.settings.value,
            gabor: { ...session.settings.value.gabor, startLevel: 3 },
        });

        expect(gabor(session).level).toBe(3);
        expect(gabor(session).flashDurationMs).toBe(170);
        expect(session.containerLevel.value).toBe(3);
    });

    it('uses the chosen stage exposure on the next trial without a reset', async () => {
        const session = await boot();
        session.updateSettings({
            ...session.settings.value,
            gabor: { ...session.settings.value.gabor, startLevel: 5 },
        });

        session.primary();
        expect(gabor(session).phase).toBe('cueing');
        vi.advanceTimersByTime(180);
        expect(gabor(session).phase).toBe('exposing');
        vi.advanceTimersByTime(109);
        expect(gabor(session).phase).toBe('exposing');
        vi.advanceTimersByTime(1);
        expect(gabor(session).phase).toBe('awaiting');
    });

    it('switches the stage mid-block without resetting the counters', async () => {
        const session = await boot();
        session.primary();
        vi.advanceTimersByTime(180 + 240);
        session.answer('left');
        expect(gabor(session).total).toBe(1);

        session.updateSettings({
            ...session.settings.value,
            gabor: { ...session.settings.value.gabor, startLevel: 4 },
        });

        expect(gabor(session).level).toBe(4);
        expect(gabor(session).total).toBe(1);
        // The old patch is dropped and the block waits at idle; it only starts
        // again on an explicit press, never on the patient's behalf.
        expect(session.snapshot.value.phase).toBe('idle');
        session.primary();
        expect(session.snapshot.value.phase).toBe('cueing');
    });

    it('drops the active RDS trial to idle when the starting disparity changes mid-block', async () => {
        const session = await boot({
            ...BASE,
            system: { ...BASE.system, mode: 'rds' },
        });
        session.primary();
        vi.advanceTimersByTime(200);
        expect(rds(session).phase).toBe('awaiting');

        session.updateSettings({
            ...session.settings.value,
            rds: { ...session.settings.value.rds, startDisparity: 2 },
        });

        expect(rds(session).disparity).toBe(2);
        expect(rds(session).level).toBe(4);
        // The old stereogram is dropped; the next trial starts at the new disparity on demand.
        expect(rds(session).phase).toBe('idle');
        session.primary();
        expect(rds(session).phase).toBe('cueing');
    });

    it('applies the starting disparity to live RDS disparity and stage immediately', async () => {
        const session = await boot({
            ...BASE,
            system: { ...BASE.system, mode: 'rds' },
        });
        expect(rds(session).level).toBe(1);
        expect(session.containerLevel.value).toBe(1);

        const mapping = [
            [2, 4],
            [1, 5],
            [6, 2],
        ] as const;
        for (const [disparity, level] of mapping) {
            session.updateSettings({
                ...session.settings.value,
                rds: { ...session.settings.value.rds, startDisparity: disparity },
            });
            expect(rds(session).disparity).toBe(disparity);
            expect(rds(session).level).toBe(level);
            expect(session.containerLevel.value).toBe(level);
            expect(session.settings.value.rds.startDisparity).toBe(disparity);
        }
    });

    it('keeps the changed starting values when the block resets', async () => {
        const session = await boot();
        session.updateSettings({
            ...session.settings.value,
            gabor: { ...session.settings.value.gabor, startLevel: 3 },
        });
        session.primary();
        vi.advanceTimersByTime(180 + 170);
        session.answer('left');
        expect(gabor(session).total).toBe(1);

        session.resetSessionProgress();

        expect(gabor(session).level).toBe(3);
        expect(gabor(session).total).toBe(0);
    });
});
