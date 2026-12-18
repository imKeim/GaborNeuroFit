/**
 * @file session-reset-audio.test.ts
 * @description The synoptophore "reset deviation" action must sound like the
 * reference (`main:src/app.ts:477-490`): the same descending error cue as a refused
 * fusion lock. It must stay silent when the reset itself is a no-op — outside
 * `synoptophore`/`aligning` or while the session is paused.
 *
 * The audio engine is mocked at the same seam as `adapters.test.ts`, so the test
 * observes the real port routing (including the mute flag) without a Web Audio
 * context.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as audioEngine from '../engine/audio';

vi.mock('../engine/audio', () => ({
    playCue: vi.fn(),
    playSuccess: vi.fn(),
    playError: vi.fn(),
    playSlip: vi.fn(),
    playLevelUp: vi.fn(),
    playLevelDown: vi.fn(),
    playGoldAward: vi.fn(),
    playSilverAward: vi.fn(),
    playReset: vi.fn(),
    playUiClick: vi.fn(),
    playSaved: vi.fn(),
    playTimerClick: vi.fn(),
    playTimerBell: vi.fn(),
}));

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

/** Minimum live tree; the synoptophore is the mode under test. */
const SETTINGS = {
    version: 2,
    system: { mode: 'synoptophore' as string, lang: 'en' as string, muted: false, monoAudio: false },
    hardware: { anaglyph: false },
    gabor: { preset: 'occlusion' as string, timerLimitMinutes: 0 },
};

/** The facade is created once per module instance, so every boot is a fresh graph. */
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

/** Starts the synoptophore block and shows a real deviation. */
function alignWithDeviation(session: Facade): void {
    session.primary();
    session.moveTarget(8, 0);
}

function synopTarget(session: Facade): number {
    const snapshot = session.snapshot.value;
    if (snapshot.mode !== 'synoptophore') throw new Error('expected the synoptophore snapshot');
    return snapshot.targetX;
}

describe('synoptophore deviation reset: cue', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('plays the error cue once and centers the target', async () => {
        const session = await boot();
        alignWithDeviation(session);
        expect(synopTarget(session)).toBe(8);
        vi.clearAllMocks();

        session.resetTarget();

        expect(synopTarget(session)).toBe(0);
        expect(audioEngine.playError).toHaveBeenCalledTimes(1);
        expect(audioEngine.playError).toHaveBeenCalledWith(false);
    });

    it('stays silent while the session is paused', async () => {
        const session = await boot();
        alignWithDeviation(session);
        session.togglePause();
        expect(session.snapshot.value.paused).toBe(true);
        vi.clearAllMocks();

        session.resetTarget();

        expect(audioEngine.playError).not.toHaveBeenCalled();
        expect(synopTarget(session)).toBe(8);
    });

    it('stays silent outside the synoptophore', async () => {
        const session = await boot();
        session.setMode('gabor');
        vi.clearAllMocks();

        session.resetTarget();

        expect(audioEngine.playError).not.toHaveBeenCalled();
    });

    it('stays silent before the alignment started', async () => {
        const session = await boot();
        expect(session.snapshot.value.phase).toBe('idle');
        vi.clearAllMocks();

        session.resetTarget();

        expect(audioEngine.playError).not.toHaveBeenCalled();
    });

    it('passes the mute flag of the settings through', async () => {
        const session = await boot({
            ...SETTINGS,
            system: { ...SETTINGS.system, muted: true },
        });
        alignWithDeviation(session);
        vi.clearAllMocks();

        session.resetTarget();

        expect(audioEngine.playError).toHaveBeenCalledTimes(1);
        expect(audioEngine.playError).toHaveBeenCalledWith(true);
    });
});
