/**
 * @file effects.ts
 * @description Declarative side effects returned by state machines. The machine
 * never executes anything itself; the runtime interprets these values, which keeps
 * every transition testable without timers, DOM or audio.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { AppMode } from '../types/clinical';

/** What the arena should draw after a transition. */
export type RenderKind = 'idle' | 'stimulus' | 'feedback' | 'calibration';

/** Audio cues understood by the audio port. */
export type AudioCue =
    | 'cue'
    | 'success'
    | 'error'
    | 'slip'
    | 'levelUp'
    | 'levelDown'
    | 'gold'
    | 'silver'
    | 'reset';

/** Why the session ended. */
export type CompletionReason = 'limit' | 'mastered' | 'timer';

export type Effect =
    | { readonly type: 'schedule'; readonly delayMs: number; readonly event: string }
    | { readonly type: 'cancelScheduled' }
    | { readonly type: 'render'; readonly kind: RenderKind; readonly mode: AppMode }
    | { readonly type: 'play'; readonly cue: AudioCue }
    | { readonly type: 'persistSession' }
    | { readonly type: 'resetSession' }
    | { readonly type: 'completeSession'; readonly reason: CompletionReason }
    | { readonly type: 'announce'; readonly key: string };
