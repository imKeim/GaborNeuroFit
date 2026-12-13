/**
 * @file settings-load-invariants.test.ts
 * @description A stored v2 tree can bypass the UI that keeps the mutually exclusive
 * settings apart. Loading it must resolve the pairs, or a mode can dead-end: with
 * both synoptophore locks on, the target can be neither moved nor locked, and the
 * alignment never completes.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createMemoryStorageAdapter } from '../adapters/storage.local.adapter';
import { SettingsRepository, SETTINGS_STORAGE_KEY } from '../core/settings/settings-repository';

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

/** The synoptophore branch, with the two locks a UI write would never leave together. */
const BOTH_LOCKS = {
    version: 2,
    system: { mode: 'synoptophore', lang: 'en', muted: true, monoAudio: false },
    hardware: { anaglyph: false },
    gabor: { preset: 'occlusion', timerLimitMinutes: 0 },
    synop: { lockVertical: true, lockHorizontal: true, pullSpeed: 2500 },
};

async function boot(tree: unknown) {
    vi.resetModules();
    localStorageMock.clear();
    localStorageMock.setItem('gnf.settings.v2', JSON.stringify(tree));

    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useSession } = await import('../app/useSession');
    return useSession();
}

describe('settings load: incompatible stored flags cannot dead-end a mode', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('resolves both synoptophore locks when the stored tree is read back', () => {
        const storage = createMemoryStorageAdapter({
            [SETTINGS_STORAGE_KEY]: JSON.stringify({ version: 2, synop: { lockVertical: true, lockHorizontal: true } }),
        });

        const loaded = new SettingsRepository(storage).load();

        // "The last lock switched on wins" is a UI rule; a tree that never went
        // through the UI has both on, and then the target cannot move at all.
        expect(loaded.synop.lockHorizontal).toBe(true);
        expect(loaded.synop.lockVertical).toBe(false);
    });

    it('lets the alignment move and lock after such a tree was loaded', async () => {
        const session = await boot(BOTH_LOCKS);
        expect(session.mode.value).toBe('synoptophore');

        session.primary();
        expect(session.snapshot.value.phase).toBe('aligning');

        // The surviving axis is the horizontal lock, so the deviation moves in Y.
        session.moveTarget(0, 3);
        expect((session.snapshot.value as { targetY?: number }).targetY).toBe(3);

        session.primary();
        expect(session.snapshot.value.phase).toBe('pulling');
    });
});
