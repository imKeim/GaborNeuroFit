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
    | 'uiClick'
    | 'saved'
    | 'timerClick'
    | 'timerEnd';

export interface AudioOptions {
    /** Stereo pan for dichoptic feedback [-1..1]. */
    readonly pan?: number;
    /** Where the pan settles by the end of the chime; defaults to `pan`. */
    readonly panTo?: number;
}

export interface AudioPort {
    play(cue: AudioCueName, options?: AudioOptions): void;
}
