/**
 * @file hints.test.ts
 * @description Timing contract of the hint presenter on a fake clock: gameplay
 * hints educate once per load for 1.2 s, systemic action hints hold the bar for
 * 2 s, hover hints debounce for 50 ms and retreat in 100 ms, the synoptophore
 * warning lives 3 s on its own timer, and the feedback pulse owns a restarted
 * 360 ms window per answer.
 * These are presentation-only timings (`main:src/ui/hint.ts`); locking them here
 * fails fast without a browser.
 */

import { describe, it, expect } from 'vitest';
import { createHintPresenter } from '../app/session/hints';
import { FakeClock } from './support/fake-clock';

const GAMEPLAY_KEYS = ['hintBtnStart', 'hintBtnLeft', 'hintBtnRight', 'hintBtnReset'];

function createPresenter() {
    const clock = new FakeClock();
    return { clock, hints: createHintPresenter(clock) };
}

describe('hint presenter', () => {
    describe('gameplay hints', () => {
        it('shows each gameplay key immediately and retires it at 1200 ms', () => {
            for (const key of GAMEPLAY_KEYS) {
                const { clock, hints } = createPresenter();

                hints.showHint(key);
                expect(hints.hintKey.value).toBe(key);

                clock.advance(1199);
                expect(hints.hintKey.value).toBe(key);

                clock.advance(1);
                expect(hints.hintKey.value).toBeNull();
                expect(clock.pendingCount).toBe(0);
            }
        });

        it('educates each gameplay key only once per load', () => {
            const { clock, hints } = createPresenter();

            hints.showHint('hintBtnStart');
            clock.advance(1200);

            hints.showHint('hintBtnStart');
            expect(hints.hintKey.value).toBeNull();
            expect(clock.pendingCount).toBe(0);

            hints.showHint('hintBtnLeft');
            expect(hints.hintKey.value).toBe('hintBtnLeft');
        });
    });

    describe('touch press hints', () => {
        it('shows immediately, holds without a timeout and lingers 2.5 s after release', () => {
            const { clock, hints } = createPresenter();
            expect(typeof hints.pressHint, 'touch press API exists').toBe('function');
            expect(typeof hints.releaseHint, 'touch release API exists').toBe('function');

            hints.pressHint('hintTimerPause');
            expect(hints.hintKey.value).toBe('hintTimerPause');
            expect(clock.pendingCount).toBe(0);

            clock.advance(10_000);
            expect(hints.hintKey.value).toBe('hintTimerPause');

            hints.releaseHint();
            clock.advance(2499);
            expect(hints.hintKey.value).toBe('hintTimerPause');
            expect(clock.pendingCount).toBe(1);

            clock.advance(1);
            expect(hints.hintKey.value).toBeNull();
            expect(clock.pendingCount).toBe(0);
        });

        it('ignores hover and focus traffic while a touch press owns the bar', () => {
            const { clock, hints } = createPresenter();

            hints.pressHint('hintTimerPause');
            hints.hoverHint(null);
            hints.hoverHint('hintTimerStart', true);
            clock.advance(200);

            expect(hints.hintKey.value).toBe('hintTimerPause');
            expect(clock.pendingCount).toBe(0);
        });

        it('replaces a held key with the latest press and starts one timer on release', () => {
            const { clock, hints } = createPresenter();

            hints.pressHint('hintTimerPause');
            hints.pressHint('hintTimerResume');
            expect(hints.hintKey.value).toBe('hintTimerResume');

            hints.releaseHint();
            expect(clock.pendingCount).toBe(1);
            clock.advance(2500);
            expect(hints.hintKey.value).toBeNull();
        });

        it('lets an action hint take the bar and never restarts its timer on touch release', () => {
            const { clock, hints } = createPresenter();

            hints.pressHint('hintTimerPause');
            hints.showHint('hintBtnSettings');
            expect(hints.hintKey.value).toBe('hintBtnSettings');

            hints.releaseHint();
            clock.advance(1999);
            expect(hints.hintKey.value).toBe('hintBtnSettings');

            clock.advance(1);
            expect(hints.hintKey.value).toBeNull();
        });

        it('clears the held state on reset so a late release cannot revive the hint', () => {
            const { clock, hints } = createPresenter();

            hints.pressHint('hintTimerPause');
            hints.resetHintState();
            expect(hints.hintKey.value).toBeNull();

            hints.releaseHint();
            clock.advance(3000);
            expect(hints.hintKey.value).toBeNull();
            expect(clock.pendingCount).toBe(0);
        });

        it('does not treat gameplay keys as touch hover hints', () => {
            const { hints } = createPresenter();

            hints.pressHint('hintBtnStart');
            expect(hints.hintKey.value).toBeNull();
        });
    });

    describe('system hints', () => {
        it('retires a systemic action hint at 2000 ms', () => {
            const { clock, hints } = createPresenter();

            hints.showHint('hintBtnSettings');
            expect(hints.hintKey.value).toBe('hintBtnSettings');

            clock.advance(1999);
            expect(hints.hintKey.value).toBe('hintBtnSettings');

            clock.advance(1);
            expect(hints.hintKey.value).toBeNull();
            expect(clock.pendingCount).toBe(0);
        });

        it('treats any non-gameplay key as systemic', () => {
            const { clock, hints } = createPresenter();

            hints.showHint('hintUnknown');
            clock.advance(1200);
            expect(hints.hintKey.value).toBe('hintUnknown');

            clock.advance(800);
            expect(hints.hintKey.value).toBeNull();
            expect(clock.pendingCount).toBe(0);
        });
    });

    describe('action lock', () => {
        it('does not let a hover retreat cut a system hint short', () => {
            const { clock, hints } = createPresenter();

            hints.showHint('hintBtnSettings');
            clock.advance(500);
            hints.hoverHint(null);

            expect(clock.pendingCount).toBe(1);
            clock.advance(1499);
            expect(hints.hintKey.value).toBe('hintBtnSettings');

            clock.advance(1);
            expect(hints.hintKey.value).toBeNull();
        });

        it('ignores hover entry while the bar is locked', () => {
            const { clock, hints } = createPresenter();

            hints.showHint('hintBtnSettings');
            hints.hoverHint('hintHover');

            clock.advance(50);
            expect(hints.hintKey.value).toBe('hintBtnSettings');
            expect(clock.pendingCount).toBe(1);
        });
    });

    describe('hover hints', () => {
        it('debounces entry by 50 ms and lives 2500 ms after appearing', () => {
            const { clock, hints } = createPresenter();

            hints.hoverHint('hintHover');
            expect(hints.hintKey.value).toBeNull();

            clock.advance(49);
            expect(hints.hintKey.value).toBeNull();

            clock.advance(1);
            expect(hints.hintKey.value).toBe('hintHover');

            clock.advance(2499);
            expect(hints.hintKey.value).toBe('hintHover');

            clock.advance(1);
            expect(hints.hintKey.value).toBeNull();
            expect(clock.pendingCount).toBe(0);
        });

        it('renders immediately when told to bypass the debounce', () => {
            const { clock, hints } = createPresenter();

            hints.hoverHint('hintHover', true);
            expect(hints.hintKey.value).toBe('hintHover');
            expect(clock.pendingCount).toBe(1);

            clock.advance(2500);
            expect(hints.hintKey.value).toBeNull();
        });

        it('renders a new hover key without debounce while a hint is on screen', () => {
            const { clock, hints } = createPresenter();

            hints.hoverHint('hintFirst', true);
            hints.hoverHint('hintSecond');

            expect(hints.hintKey.value).toBe('hintSecond');
            expect(clock.pendingCount).toBe(1);

            clock.advance(2500);
            expect(hints.hintKey.value).toBeNull();
        });

        it('retreats 100 ms after the pointer leaves', () => {
            const { clock, hints } = createPresenter();

            hints.hoverHint('hintHover', true);
            hints.hoverHint(null);

            clock.advance(99);
            expect(hints.hintKey.value).toBe('hintHover');

            clock.advance(1);
            expect(hints.hintKey.value).toBeNull();
        });

        it('cancels the retreat when a new key arrives inside the window', () => {
            const { clock, hints } = createPresenter();

            hints.hoverHint('hintFirst', true);
            hints.hoverHint(null);

            clock.advance(50);
            hints.hoverHint('hintSecond');
            expect(hints.hintKey.value).toBe('hintSecond');

            clock.advance(60);
            expect(hints.hintKey.value).toBe('hintSecond');
        });

        it('cancels a pending debounce when the pointer leaves', () => {
            const { clock, hints } = createPresenter();

            hints.hoverHint('hintHover');
            clock.advance(49);
            hints.hoverHint(null);

            clock.advance(2);
            expect(hints.hintKey.value).toBeNull();

            clock.advance(100);
            expect(hints.hintKey.value).toBeNull();
            expect(clock.pendingCount).toBe(0);
        });

        it('ignores gameplay keys', () => {
            for (const key of GAMEPLAY_KEYS) {
                const { clock, hints } = createPresenter();

                hints.hoverHint(key);
                clock.advance(50);

                expect(hints.hintKey.value).toBeNull();
                expect(clock.pendingCount).toBe(0);
            }
        });
    });

    describe('synoptophore warning', () => {
        it('lives 3000 ms', () => {
            const { clock, hints } = createPresenter();

            hints.showWarning('synopWarning');
            expect(hints.warning.value).toBe('synopWarning');

            clock.advance(2999);
            expect(hints.warning.value).toBe('synopWarning');

            clock.advance(1);
            expect(hints.warning.value).toBeNull();
            expect(clock.pendingCount).toBe(0);
        });

        it('keeps its own timer independent of the status-bar hint', () => {
            const { clock, hints } = createPresenter();

            hints.showWarning('synopWarning');
            hints.showHint('hintBtnSettings');

            clock.advance(2000);
            expect(hints.hintKey.value).toBeNull();
            expect(hints.warning.value).toBe('synopWarning');

            clock.advance(1000);
            expect(hints.warning.value).toBeNull();
            expect(clock.pendingCount).toBe(0);
        });

        it('replaces the previous warning and leaves no orphan timer', () => {
            const { clock, hints } = createPresenter();

            hints.showWarning('first');
            clock.advance(1000);
            hints.showWarning('second');

            expect(hints.warning.value).toBe('second');
            expect(clock.pendingCount).toBe(1);

            clock.advance(2999);
            expect(hints.warning.value).toBe('second');

            clock.advance(1);
            expect(hints.warning.value).toBeNull();
            expect(clock.pendingCount).toBe(0);
        });
    });

    describe('feedback pulse', () => {
        it('clears 360 ms after the pulse', () => {
            const { clock, hints } = createPresenter();

            hints.pulseFeedback('success');
            expect(hints.feedback.value).toBe('success');

            clock.advance(359);
            expect(hints.feedback.value).toBe('success');

            clock.advance(1);
            expect(hints.feedback.value).toBe('none');
            expect(clock.pendingCount).toBe(0);
        });

        it('restarts the 360 ms window on a second pulse of the same kind', () => {
            const { clock, hints } = createPresenter();

            hints.pulseFeedback('success');
            clock.advance(300);
            hints.pulseFeedback('success');

            clock.advance(100);
            expect(hints.feedback.value).toBe('success');

            clock.advance(260);
            expect(hints.feedback.value).toBe('none');
            expect(clock.pendingCount).toBe(0);
        });

        it('does not let the first timer clear a pulse of another kind', () => {
            const { clock, hints } = createPresenter();

            hints.pulseFeedback('success');
            clock.advance(300);
            hints.pulseFeedback('error');

            clock.advance(60);
            expect(hints.feedback.value).toBe('error');

            clock.advance(300);
            expect(hints.feedback.value).toBe('none');
            expect(clock.pendingCount).toBe(0);
        });

        it('keeps the last visible outcome after the pulse and clears it on reset', () => {
            const { clock, hints } = createPresenter();

            expect(hints.lastOutcome.value).toBe('none');
            hints.pulseFeedback('success');
            expect(hints.lastOutcome.value).toBe('success');

            clock.advance(360);
            expect(hints.feedback.value).toBe('none');
            expect(hints.lastOutcome.value).toBe('success');

            hints.pulseFeedback('error');
            expect(hints.lastOutcome.value).toBe('error');

            hints.resetHintState();
            expect(hints.lastOutcome.value).toBe('none');

            // A pending pulse timer may only clear `feedback`, never revive the old outcome.
            clock.advance(360);
            expect(hints.lastOutcome.value).toBe('none');
        });
    });

    describe('reset', () => {
        it('clears hint, warning, feedback and every pending timer', () => {
            const { clock, hints } = createPresenter();

            hints.hoverHint('hintHover', true);
            hints.hoverHint(null);
            hints.showWarning('synopWarning');
            expect(clock.pendingCount).toBe(3);

            hints.resetHintState();

            expect(hints.hintKey.value).toBeNull();
            expect(hints.warning.value).toBeNull();
            expect(hints.feedback.value).toBe('none');
            expect(clock.pendingCount).toBe(0);

            clock.advance(5000);
            expect(hints.hintKey.value).toBeNull();
            expect(hints.warning.value).toBeNull();
            expect(hints.feedback.value).toBe('none');
        });

        it('leaves nothing to resurrect from a pending pulse', () => {
            const { hints, clock } = createPresenter();

            hints.pulseFeedback('success');
            hints.showHint('hintBtnSettings');

            hints.resetHintState();

            expect(hints.hintKey.value).toBeNull();
            expect(hints.feedback.value).toBe('none');
            /** The pulse timer outlives the reset; it can only write `none`. */
            expect(clock.pendingCount).toBe(1);

            clock.advance(360);
            expect(hints.feedback.value).toBe('none');
            expect(clock.pendingCount).toBe(0);
        });
    });

    describe('timer hygiene', () => {
        it('replaces the previous hint without orphaning its timer', () => {
            const { clock, hints } = createPresenter();

            hints.showHint('hintBtnSettings');
            hints.showHint('hintUnknown');

            expect(hints.hintKey.value).toBe('hintUnknown');
            expect(clock.pendingCount).toBe(1);

            clock.advance(1999);
            expect(hints.hintKey.value).toBe('hintUnknown');

            clock.advance(1);
            expect(hints.hintKey.value).toBeNull();
            expect(clock.pendingCount).toBe(0);
        });

        it('drops a pending hover debounce when an action hint takes the bar', () => {
            const { clock, hints } = createPresenter();

            hints.hoverHint('hintHover');
            hints.showHint('hintBtnSettings');

            expect(clock.pendingCount).toBe(1);

            clock.advance(50);
            expect(hints.hintKey.value).toBe('hintBtnSettings');
        });
    });
});
