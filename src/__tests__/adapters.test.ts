/**
 * @file adapters.test.ts
 * @description Port adapters: audio routing honours mute settings, the repository
 * adapter maps names correctly, and the render adapter is safe without a canvas.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as audioEngine from '../engine/audio';
import { createAudioAdapter } from '../adapters/audio.adapter';
import { createRepositoryAdapter, type RepositoryBackend } from '../adapters/repository.adapter';
import { createRenderAdapter } from '../adapters/canvas/render.adapter';
import { DEFAULT_SETTINGS, type SettingsV2 } from '../core/settings/schema';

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

const settingsWith = (patch: (settings: SettingsV2) => SettingsV2): (() => SettingsV2) => {
    const value = patch(structuredClone(DEFAULT_SETTINGS));
    return () => value;
};

describe('audio adapter', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('passes the mute flag to the synthesizer', () => {
        createAudioAdapter(settingsWith((s) => ({ ...s, system: { ...s.system, muted: true } }))).play('cue');
        expect(audioEngine.playCue).toHaveBeenCalledWith(true);
    });

    it('routes success with pan, mono preference and the pan destination', () => {
        createAudioAdapter(settingsWith((s) => ({ ...s, system: { ...s.system, monoAudio: true } }))).play('success', {
            pan: -0.4,
            panTo: 0,
        });
        expect(audioEngine.playSuccess).toHaveBeenCalledWith(false, -0.4, true, 0);
    });

    it('sweeps the success chime to the centre when asked', () => {
        createAudioAdapter(settingsWith((s) => s)).play('success', { pan: 0.4, panTo: 0 });
        expect(audioEngine.playSuccess).toHaveBeenCalledWith(false, 0.4, false, 0);
    });

    it('passes the mute flag to the interface click and the saved confirmation', () => {
        const audio = createAudioAdapter(settingsWith((s) => ({ ...s, system: { ...s.system, muted: true } })));
        audio.play('uiClick');
        audio.play('saved');
        expect(audioEngine.playUiClick).toHaveBeenCalledWith(true);
        expect(audioEngine.playSaved).toHaveBeenCalledWith(true);
    });

    it('plays the interface cues when the sound is on', () => {
        const audio = createAudioAdapter(settingsWith((s) => s));
        audio.play('uiClick');
        audio.play('saved');
        expect(audioEngine.playUiClick).toHaveBeenCalledWith(false);
        expect(audioEngine.playSaved).toHaveBeenCalledWith(false);
    });

    it('routes the Pomodoro button click and expiry bell with the mute flag', () => {
        const muted = createAudioAdapter(settingsWith((s) => ({ ...s, system: { ...s.system, muted: true } })));
        muted.play('timerClick');
        muted.play('timerEnd');
        expect(audioEngine.playTimerClick).toHaveBeenCalledWith(true);
        expect(audioEngine.playTimerBell).toHaveBeenCalledWith(true);

        const live = createAudioAdapter(settingsWith((s) => s));
        live.play('timerClick');
        live.play('timerEnd');
        expect(audioEngine.playTimerClick).toHaveBeenLastCalledWith(false);
        expect(audioEngine.playTimerBell).toHaveBeenLastCalledWith(false);
    });

    it('maps every award cue', () => {
        const audio = createAudioAdapter(settingsWith((s) => s));
        audio.play('gold');
        audio.play('silver');
        expect(audioEngine.playGoldAward).toHaveBeenCalled();
        expect(audioEngine.playSilverAward).toHaveBeenCalled();
    });
});

describe('repository adapter', () => {
    const backend: RepositoryBackend = {
        init: vi.fn(),
        migrateLegacyDatabase: vi.fn(),
        saveSession: vi.fn(),
        getProfiles: vi.fn(() => []),
        getActiveProfileId: vi.fn(() => 'usr_1'),
        setActiveProfileId: vi.fn(),
        createProfile: vi.fn(() => null),
        deleteProfile: vi.fn(),
        clearActiveUserHistory: vi.fn(),
        getGaborSessionsForActiveUser: vi.fn(() => []),
        getSynopSessionsForActiveUser: vi.fn(() => []),
        getRdsSessionsForActiveUser: vi.fn(() => []),
        getSessionsForActiveUser: vi.fn(() => []),
    };

    it('delegates profile and session queries to the backend', () => {
        const repository = createRepositoryAdapter(backend);
        repository.getProfiles();
        repository.getGaborSessions();
        repository.getSynopSessions();
        repository.getRdsSessions();
        repository.getAllSessions();
        repository.setActiveProfileId('usr_2');

        expect(backend.getProfiles).toHaveBeenCalled();
        expect(backend.getGaborSessionsForActiveUser).toHaveBeenCalled();
        expect(backend.getSynopSessionsForActiveUser).toHaveBeenCalled();
        expect(backend.getRdsSessionsForActiveUser).toHaveBeenCalled();
        expect(backend.getSessionsForActiveUser).toHaveBeenCalled();
        expect(backend.setActiveProfileId).toHaveBeenCalledWith('usr_2');
    });

    it('forwards session writes and initialization', () => {
        const repository = createRepositoryAdapter(backend);
        repository.init({ title: 'x' });
        repository.saveSession({ sessionId: 's1', protocol: 'rds' });

        expect(backend.init).toHaveBeenCalledWith({ title: 'x' });
        expect(backend.saveSession).toHaveBeenCalledWith({ sessionId: 's1', protocol: 'rds' });
    });
});

describe('render adapter without a canvas', () => {
    const adapter = createRenderAdapter({
        gaborCanvas: null,
        overlayCanvas: null,
        overlayCtx: null,
        settings: () => DEFAULT_SETTINGS,
    });

    it('never throws when the arena is not mounted yet', () => {
        expect(() => {
            adapter.idle('gabor', true);
            adapter.gabor({
                angleDeg: 20,
                contrast: 0.5,
                flankerContrast: 0.5,
                frequency: 0.08,
                sigma: 30,
                offsetX: 0,
                offsetY: 0,
                flankerPhaseOffset: 0,
                aspectRatio: 1,
                hideCentral: false,
            });
            adapter.rds({
                disparity: 4,
                dotSize: 4,
                density: 0.5,
                targetSide: 'left',
                targetY: 0,
                driftX: 0,
                driftY: 0,
                floating: false,
                shuffleNoise: true,
                hideShape: false,
            });
            adapter.synop({ targetX: 10, targetY: 0, flickerFactor: 1 });
            adapter.fusionTest('gabor');
            adapter.resize();
        }).not.toThrow();
    });

    it('clears the overlay before every Gabor fusion-lock stroke', () => {
        const calls: string[] = [];
        const target: Record<string, unknown> = {};
        const overlayCtx = new Proxy(target, {
            get(object, prop) {
                if (typeof prop === 'symbol') return undefined;
                if (prop in object) return object[prop];
                const method = (..._args: unknown[]): void => {
                    calls.push(String(prop));
                };
                object[prop as string] = method;
                return method;
            },
            set(object, prop, value) {
                if (typeof prop !== 'symbol') object[prop as string] = value;
                return true;
            },
        }) as unknown as CanvasRenderingContext2D;
        const gaborCanvas = {
            width: 256,
            height: 256,
            getContext: () => null,
        } as unknown as HTMLCanvasElement;
        const overlayCanvas = { width: 256, height: 256 } as unknown as HTMLCanvasElement;
        const live = createRenderAdapter({
            gaborCanvas,
            overlayCanvas,
            overlayCtx,
            settings: () => ({ ...DEFAULT_SETTINGS, gabor: { ...DEFAULT_SETTINGS.gabor, fusionLock: true } }),
        });
        const frame = {
            angleDeg: 20,
            contrast: 0.5,
            flankerContrast: 0.5,
            frequency: 0.08,
            sigma: 30,
            offsetX: 0,
            offsetY: 0,
            flankerPhaseOffset: 0,
            aspectRatio: 1,
            hideCentral: false,
        };

        live.gabor(frame);
        live.gabor(frame);

        const clears = calls.flatMap((name, index) => (name === 'clearRect' ? [index] : []));
        const strokes = calls.flatMap((name, index) => (name === 'stroke' ? [index] : []));
        expect(clears).toHaveLength(2);
        expect(strokes).toHaveLength(10);
        // Every paint starts from an empty overlay, so repeating the lock frame can
        // never fill in its anti-aliased edges and thicken the drawn border.
        expect(clears[0]).toBeLessThan(strokes[0]);
        expect(clears[1]).toBeGreaterThan(strokes[4]);
        expect(clears[1]).toBeLessThan(strokes[5]);
        expect(calls[clears[0]]).toBe('clearRect');
        expect(calls[clears[1]]).toBe('clearRect');
    });
});

