/**
 * @file audio.port.ts
 * @description Audio contract. Cues are named clinically, not by filename.
 */

export type AudioCueName =
    | 'cue'
    | 'success'
    | 'error'
    | 'slip'
    | 'levelUp'
    | 'levelDown'
    | 'gold'
    | 'silver'
    | 'reset'
    | 'uiClick';

export interface AudioOptions {
    /** Stereo pan for dichoptic feedback [-1..1]. */
    readonly pan?: number;
}

export interface AudioPort {
    play(cue: AudioCueName, options?: AudioOptions): void;
}
