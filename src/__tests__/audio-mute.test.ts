/**
 * @file audio-mute.test.ts
 * @description The mute flag is not only an adapter promise: the synthesizer itself
 * must not touch the audio hardware for interface cues while muted (decision 33).
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { playSaved, playTimerBell, playTimerClick, playUiClick } from '../engine/audio';

/** Minimal Web Audio face used by initAudio and the two interface cues. */
function installFakeAudio(): { oscillators: () => number; restore: () => void } {
    let oscillators = 0;
    const param = () => ({
        setValueAtTime: () => {},
        linearRampToValueAtTime: () => {},
        exponentialRampToValueAtTime: () => {},
    });
    const node = () => ({ connect: () => {} });
    class FakeAudioContext {
        readonly state = 'running';
        readonly currentTime = 0;
        readonly destination = {};
        resume(): void {}
        createOscillator(): unknown {
            oscillators += 1;
            return { ...node(), type: 'sine', frequency: param(), start: () => {}, stop: () => {} };
        }
        createGain(): unknown {
            return { ...node(), gain: param() };
        }
    }
    const original = Object.getOwnPropertyDescriptor(window, 'AudioContext');
    const originalWebkit = Object.getOwnPropertyDescriptor(window, 'webkitAudioContext');
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAudioContext });
    Object.defineProperty(window, 'webkitAudioContext', { configurable: true, value: FakeAudioContext });
    return {
        oscillators: () => oscillators,
        restore: () => {
            if (original) Object.defineProperty(window, 'AudioContext', original);
            else Reflect.deleteProperty(window, 'AudioContext');
            if (originalWebkit) Object.defineProperty(window, 'webkitAudioContext', originalWebkit);
            else Reflect.deleteProperty(window, 'webkitAudioContext');
        },
    };
}

describe('interface cues honour the mute flag in the synthesizer', () => {
    let fake: ReturnType<typeof installFakeAudio>;

    beforeEach(() => {
        fake = installFakeAudio();
    });

    afterEach(() => {
        fake.restore();
    });

    it('creates no oscillator when muted', () => {
        playUiClick(true);
        playSaved(true);
        playTimerClick(true);
        playTimerBell(true);
        expect(fake.oscillators()).toBe(0);
    });

    it('synthesizes the interface and timer cues when the sound is on', () => {
        playUiClick(false);
        playSaved(false);
        playTimerClick(false);
        // A hammered bell rings a whole trill of partials, not a single tone.
        const beforeBell = fake.oscillators();
        playTimerBell(false);
        expect(beforeBell).toBeGreaterThanOrEqual(3);
        expect(fake.oscillators() - beforeBell).toBeGreaterThanOrEqual(14);
    });
});
