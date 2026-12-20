/**
 * @file session-continue.test.ts
 * @description Arena click on a finished block clears it and starts the next trial
 * at once in every mode, including a block the fatigue timer closed mid-phase.
 * The Start button keeps its simple reset semantics and is covered elsewhere.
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

type Overrides = {
    mode?: 'gabor' | 'rds' | 'synoptophore';
    gabor?: Record<string, unknown>;
    rds?: Record<string, unknown>;
    synop?: Record<string, unknown>;
};

function settingsTree(overrides: Overrides = {}): Record<string, unknown> {
    const tree = structuredClone(BASE) as Record<string, unknown>;
    if (overrides.mode) (tree.system as Record<string, unknown>).mode = overrides.mode;
    if (overrides.gabor) Object.assign(tree.gabor as Record<string, unknown>, overrides.gabor);
    if (overrides.rds) Object.assign(tree.rds as Record<string, unknown>, overrides.rds);
    if (overrides.synop) Object.assign(tree.synop as Record<string, unknown>, overrides.synop);
    return tree;
}

async function boot(overrides: Overrides = {}) {
    vi.resetModules();
    localStorageMock.clear();
    localStorageMock.setItem('gnf.settings.v2', JSON.stringify(settingsTree(overrides)));
    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useSession } = await import('../app/useSession');
    return useSession();
}

describe('arena click on a completed block continues the session', () => {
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

    it('Gabor: resets the block and starts the first flash immediately', async () => {
        const session = await boot({ gabor: { sessionLimit: 1 } });
        session.primary();
        vi.advanceTimersByTime(500);
        session.answer('left');
        vi.advanceTimersByTime(300);
        expect(session.snapshot.value.gate).toBe('completed');

        session.continueAfterCompletion();

        expect(session.snapshot.value.gate).toBe('running');
        expect(session.snapshot.value.phase).toBe('cueing');
        expect(session.completionReason.value).toBeNull();
        const snapshot = session.snapshot.value;
        if (snapshot.mode !== 'gabor') throw new Error('expected gabor');
        expect(snapshot.total).toBe(0);
        vi.advanceTimersByTime(600);
        expect(session.snapshot.value.phase).toBe('awaiting');
    });

    it('RDS: resets the block and starts the first stereogram immediately', async () => {
        const session = await boot({ mode: 'rds', rds: { sessionLimit: 1 } });
        session.primary();
        vi.advanceTimersByTime(200);
        session.answer('right');
        vi.advanceTimersByTime(300);
        expect(session.snapshot.value.gate).toBe('completed');

        session.continueAfterCompletion();

        expect(session.snapshot.value.gate).toBe('running');
        expect(session.snapshot.value.phase).toBe('cueing');
        const snapshot = session.snapshot.value;
        if (snapshot.mode !== 'rds') throw new Error('expected rds');
        expect(snapshot.total).toBe(0);
        vi.advanceTimersByTime(200);
        expect(session.snapshot.value.phase).toBe('awaiting');
    });

    it('synoptophore: resets a won pull and starts alignment again', async () => {
        const session = await boot({ mode: 'synoptophore' });
        session.primary();
        session.moveTarget(3, 0);
        session.primary();
        vi.advanceTimersByTime(3100);
        expect(session.snapshot.value.gate).toBe('completed');

        session.continueAfterCompletion();

        expect(session.snapshot.value.gate).toBe('running');
        expect(session.snapshot.value.phase).toBe('aligning');
        const snapshot = session.snapshot.value;
        if (snapshot.mode !== 'synoptophore') throw new Error('expected synoptophore');
        expect(snapshot.targetX).toBe(0);
        expect(snapshot.targetY).toBe(0);
    });

    it('synoptophore: a block closed by the fatigue timer mid-alignment starts again', async () => {
        const session = await boot({ mode: 'synoptophore', gabor: { timerLimitMinutes: 1 } });
        session.toggleTimer();
        session.primary();
        expect(session.snapshot.value.phase).toBe('aligning');
        vi.advanceTimersByTime(60_000);
        expect(session.snapshot.value.gate).toBe('completed');
        expect(session.snapshot.value.phase).toBe('aligning');
        expect(session.snapshot.value.paused).toBe(false);
        expect(session.timerActive.value).toBe(false);

        session.continueAfterCompletion();

        expect(session.snapshot.value.gate).toBe('running');
        expect(session.snapshot.value.paused).toBe(false);
        expect(session.snapshot.value.phase).toBe('aligning');
        expect(session.completionReason.value).toBeNull();
        expect(session.timerActive.value).toBe(false);
        // A second trial can be locked after the reset, so the runtime is not stuck.
        session.moveTarget(3, 0);
        session.primary();
        expect(session.snapshot.value.phase).toBe('pulling');
    });

    it('Start button reset stays a plain reset to the idle start screen', async () => {
        const session = await boot({ mode: 'synoptophore', gabor: { timerLimitMinutes: 1 } });
        session.toggleTimer();
        session.primary();
        vi.advanceTimersByTime(60_000);
        expect(session.snapshot.value.gate).toBe('completed');

        session.primary();

        expect(session.snapshot.value.gate).toBe('running');
        expect(session.snapshot.value.phase).toBe('idle');
    });
});
