/**
 * @file settings-everyday-logic.test.ts
 * @description Everyday-logic audit of settings whose label or help text promises
 * one thing while the clinical legacy path does another. Expected failures are
 * deliberate: each `{ fails: true }` case is an open finding for the owner to
 * either fix or codify as intended legacy behaviour. When the behaviour changes,
 * Vitest reports an unexpected pass and this file must be updated.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyGaborTrial } from '../core/psychometrics/gabor-staircase';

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

async function boot(overrides: { mode?: 'gabor' | 'rds'; gabor?: Record<string, unknown>; rds?: Record<string, unknown> } = {}) {
    vi.resetModules();
    localStorageMock.clear();
    localStorageMock.setItem(
        'gnf.settings.v2',
        JSON.stringify({
            version: 2,
            system: { mode: overrides.mode ?? 'gabor', lang: 'en', muted: true, monoAudio: false },
            hardware: { anaglyph: true },
            gabor: { preset: 'occlusion', timerLimitMinutes: 0, autoAdvance: true, sessionLimit: 0, ...overrides.gabor },
            rds: { autoAdvance: true, sessionLimit: 0, ...overrides.rds },
        })
    );
    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useSession } = await import('../app/useSession');
    return useSession();
}

function settle(session: Awaited<ReturnType<typeof boot>>, budget = 12_000): void {
    for (let spent = 0; spent < budget; spent += 50) {
        vi.advanceTimersByTime(50);
        const snapshot = session.snapshot.value;
        if (snapshot.mode === 'gabor' && (snapshot.phase === 'awaiting' || snapshot.phase === 'idle')) return;
        if (snapshot.mode === 'rds' && (snapshot.phase === 'awaiting' || snapshot.phase === 'idle')) return;
        if (snapshot.gate !== 'running') return;
    }
}

describe('everyday logic: labels versus behaviour', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it(
        'keeps the Gabor level when the 85% window fires with Auto Stage Progression off',
        { fails: true },
        () => {
            const result = applyGaborTrial({
                isCorrect: true,
                level: 1,
                contrast: 0.5,
                streak: 0,
                staircaseStreak: 0,
                history: Array.from({ length: 19 }, () => 1),
                allowStageAdvance: false,
                allowLowContrast: false,
            });
            expect(result.level).toBe(1);
        }
    );

    it(
        'keeps the Gabor level when three correct answers hit the contrast floor with Auto Stage Progression off',
        { fails: true },
        () => {
            const result = applyGaborTrial({
                isCorrect: true,
                level: 1,
                contrast: 0.05,
                streak: 0,
                staircaseStreak: 2,
                history: [],
                allowStageAdvance: false,
                allowLowContrast: false,
            });
            expect(result.level).toBe(1);
        }
    );

    it(
        'does not auto-advance Gabor after a wrong answer when the help promises "after a correct answer"',
        { fails: true },
        async () => {
            const session = await boot({ gabor: { autoAdvance: true } });
            session.primary();
            settle(session);
            const snapshot = session.snapshot.value;
            if (snapshot.mode !== 'gabor') throw new Error('expected gabor');
            expect(snapshot.phase).toBe('awaiting');
            session.answer(snapshot.angleDeg < 0 ? 'right' : 'left');
            vi.advanceTimersByTime(300);
            expect(session.snapshot.value.phase).toBe('idle');
        }
    );

    it(
        'does not auto-advance RDS after a wrong answer when the help promises "after a correct answer"',
        { fails: true },
        async () => {
            const session = await boot({ mode: 'rds', rds: { autoAdvance: true } });
            session.primary();
            settle(session);
            const snapshot = session.snapshot.value;
            if (snapshot.mode !== 'rds') throw new Error('expected rds');
            expect(snapshot.phase).toBe('awaiting');
            session.answer(snapshot.targetSide === 'left' ? 'right' : 'left');
            vi.advanceTimersByTime(300);
            expect(session.snapshot.value.phase).toBe('idle');
        }
    );
});
