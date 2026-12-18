/**
 * @file audio.adapter.ts
 * @description Routes named cues to the existing synthesizer, applying the user's
 * mute and mono preferences from settings.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import {
    playCue,
    playSuccess,
    playError,
    playSlip,
    playLevelUp,
    playLevelDown,
    playGoldAward,
    playSilverAward,
    playReset,
    playUiClick,
    playSaved,
    playTimerClick,
    playTimerBell,
} from '../engine/audio';
import type { AudioCueName, AudioOptions, AudioPort } from '../ports/audio.port';
import type { SettingsV2 } from '../core/settings/schema';

export function createAudioAdapter(settings: () => SettingsV2): AudioPort {
    return {
        play(cue: AudioCueName, options: AudioOptions = {}): void {
            const { muted, monoAudio } = settings().system;
            switch (cue) {
                case 'cue':
                    playCue(muted);
                    break;
                case 'success':
                    playSuccess(muted, options.pan ?? 0, monoAudio, options.panTo ?? options.pan ?? 0);
                    break;
                case 'error':
                    playError(muted);
                    break;
                case 'slip':
                    playSlip(muted);
                    break;
                case 'levelUp':
                    playLevelUp(muted);
                    break;
                case 'levelDown':
                    playLevelDown(muted);
                    break;
                case 'gold':
                    playGoldAward(muted);
                    break;
                case 'silver':
                    playSilverAward(muted);
                    break;
                case 'reset':
                    playReset(muted);
                    break;
                case 'uiClick':
                    playUiClick(muted);
                    break;
                case 'saved':
                    playSaved(muted);
                    break;
                case 'timerClick':
                    playTimerClick(muted);
                    break;
                case 'timerEnd':
                    playTimerBell(muted);
                    break;
            }
        },
    };
}

