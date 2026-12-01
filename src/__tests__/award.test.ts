/**
 * @file award.test.ts
 * @description The end-of-session dialog selector. `main` ended the Pomodoro timer
 * with a real alert and the child build restored the award dialog after the
 * celebration flash; both decisions live in one pure function so they are testable
 * without a browser, timers or i18n. The keys are translated by the caller.
 */

import { describe, expect, it } from 'vitest';
import { parseSettings } from '../core/settings/schema';
import { AWARD_DELAY_MS, awardFor } from '../ui/award';

/** Distinct limits, so a test can tell which module was read. */
const settings = parseSettings({ gabor: { sessionLimit: 42 }, rds: { sessionLimit: 17 } });

describe('AWARD_DELAY_MS', () => {
    it('waits out the 400 ms acknowledgement and the 6×120 ms celebration', () => {
        expect(AWARD_DELAY_MS).toBe(1120);
    });
});

describe('awardFor', () => {
    it('has nothing to say while no session has finished', () => {
        expect(awardFor(null, 'gabor', settings)).toBeNull();
        expect(awardFor(null, 'synoptophore', settings)).toBeNull();
        expect(awardFor(null, 'rds', settings)).toBeNull();
    });

    it('announces the Pomodoro timer at once, in every mode', () => {
        for (const mode of ['gabor', 'synoptophore', 'rds'] as const) {
            expect(awardFor('timer', mode, settings)).toEqual({
                titleKey: 'titlePomodoro',
                textKey: 'sessionTimerCompleted',
                params: {},
                delayMs: 0,
            });
        }
    });

    it('gives the synoptophore no award for a limit or mastery', () => {
        expect(awardFor('limit', 'synoptophore', settings)).toBeNull();
        expect(awardFor('mastered', 'synoptophore', settings)).toBeNull();
    });

    it('ends the Gabor limit with the silver dialog after the flash', () => {
        expect(awardFor('limit', 'gabor', settings)).toEqual({
            titleKey: 'titleSilver',
            textKey: 'sessionCompleted',
            params: { limit: 42 },
            delayMs: 1120,
        });
    });

    it('ends Gabor stage 5 with the gold dialog after the flash', () => {
        expect(awardFor('mastered', 'gabor', settings)).toEqual({
            titleKey: 'titleGold',
            textKey: 'sessionMastered',
            params: { limit: 42 },
            delayMs: 1120,
        });
    });

    it('uses the RDS wording and the RDS limit for the stereogram', () => {
        expect(awardFor('limit', 'rds', settings)).toEqual({
            titleKey: 'titleSilverRDS',
            textKey: 'sessionCompletedRDS',
            params: { limit: 17 },
            delayMs: 1120,
        });
        expect(awardFor('mastered', 'rds', settings)).toEqual({
            titleKey: 'titleGoldRDS',
            textKey: 'sessionMasteredRDS',
            params: { limit: 17 },
            delayMs: 1120,
        });
    });
});
