/**
 * @file award.ts
 * @description End-of-session dialog selector. Two reference behaviours meet here:
 * `main:src/controller/gabor.ts` and `rds.ts` end a daily limit with the silver
 * dialog and stage 5 mastery with the gold one, after a 400 ms acknowledgement and
 * a 6×120 ms celebration flash; `main:src/app.ts` ends the Pomodoro timer with the
 * 🍅 alert at once, in any mode. The synoptophore has no award.
 *
 * The module is framework-free: it returns translation keys and named parameters,
 * the caller owns `t()` and the dialog. Keeping the rules out of the component made
 * the 60-second timer testable without a browser.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { CompletionReason } from '../core/fsm/effects';
import type { AppMode } from '../core/types/clinical';
import type { SettingsV2 } from '../core/settings/schema';

/** `main` shows the dialog after its 400 ms acknowledgement and the 6×120 ms flash. */
export const AWARD_DELAY_MS = 400 + 6 * 120;

/** A dialog still to be shown, in the caller's language. */
export interface Award {
    readonly titleKey: string;
    readonly textKey: string;
    readonly params: Readonly<Record<string, number>>;
    readonly delayMs: number;
}

/**
 * Picks the dialog for a finished session, or `null` when the reason earns none.
 * The Pomodoro timer applies to every mode and is never delayed; the module awards
 * belong to Gabor and RDS and name the limit of the module that just closed.
 */
export function awardFor(
    reason: CompletionReason | null,
    mode: AppMode,
    settings: SettingsV2,
): Award | null {
    if (reason === null) return null;

    if (reason === 'timer') {
        return {
            titleKey: 'titlePomodoro',
            textKey: 'sessionTimerCompleted',
            params: {},
            delayMs: 0,
        };
    }

    if (mode === 'synoptophore') return null;

    const suffix = mode === 'rds' ? 'RDS' : '';
    return {
        titleKey: reason === 'mastered' ? `titleGold${suffix}` : `titleSilver${suffix}`,
        textKey: reason === 'mastered' ? `sessionMastered${suffix}` : `sessionCompleted${suffix}`,
        params: { limit: mode === 'rds' ? settings.rds.sessionLimit : settings.gabor.sessionLimit },
        delayMs: AWARD_DELAY_MS,
    };
}
