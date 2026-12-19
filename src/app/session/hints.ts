/**
 * @file hints.ts
 * @description Hint presenter of the shell. It owns the status-bar hint, the
 * synoptophore warning and the answer feedback pulse, so the composition root only
 * forwards their refs and functions to the facade.
 *
 * The three surfaces look alike but keep separate timers: an action hint locks the
 * bar, a hover hint debounces and retreats, and the warning lives on the scoreboard
 * with its own clock. Timings are presentation-only (`main:src/ui/hint.ts`); no
 * clinical value depends on them.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { ref, type Ref } from 'vue';
import type { ClockPort } from '../../ports/clock.port';

/**
 * Presentation timings of `main:src/ui/hint.ts`. They are hud-only: no clinical
 * value depends on them.
 */
const GAMEPLAY_HINT_KEYS = new Set(['hintBtnStart', 'hintBtnLeft', 'hintBtnRight', 'hintBtnReset']);
const GAMEPLAY_HINT_MS = 1200;
const SYSTEM_HINT_MS = 2000;
const HOVER_HINT_MS = 2500;
const HOVER_DEBOUNCE_MS = 50;
const HOVER_HIDE_MS = 100;
/** The reference keeps the anti-cheat warning on the scoreboard for three seconds. */
const WARNING_MS = 3000;
/** The answer feedback pulse lives 360 ms and restarts on every answer. */
const FEEDBACK_MS = 360;

export interface HintPresenter {
    hintKey: Ref<string | null>;
    warning: Ref<string | null>;
    feedback: Ref<'none' | 'success' | 'error'>;
    /** Last answered trial outcome; survives the 360 ms pulse until the next answer or reset. */
    lastOutcome: Ref<'none' | 'success' | 'error'>;
    showHint(key: string): void;
    hoverHint(key: string | null, immediate?: boolean): void;
    /**
     * Touch press: shows `key` at once and holds it without a timer until
     * `releaseHint` starts the standard hover budget. Mouse hover and focus
     * traffic are ignored while the touch owns the bar, so the focus events of
     * the same tap can never shorten or cancel the held caption.
     */
    pressHint(key: string): void;
    releaseHint(): void;
    showWarning(key: string): void;
    pulseFeedback(kind: 'success' | 'error'): void;
    resetHintState(): void;
}

export function createHintPresenter(clock: ClockPort): HintPresenter {
    const hintKey = ref<string | null>(null);
    const warning = ref<string | null>(null);
    const feedback = ref<'none' | 'success' | 'error'>('none');
    const lastOutcome = ref<'none' | 'success' | 'error'>('none');
    let hintHandle = 0;
    let hoverDebounceHandle = 0;
    let hoverHideHandle = 0;
    let warningHandle = 0;
    /** Handle of the running feedback pulse; `resetHintState` leaves it armed, it can only write `none`. */
    let pulseHandle = 0;
    /** An action hint owns the bar and ignores `mouseout`, exactly like the reference. */
    let hintActionLocked = false;
    /** A finger is holding a hint target; the caption stays until release. */
    let touchHeld = false;
    /** Gameplay hints educate once per page load, not once per trial. */
    const gameplayHintsShown = new Set<string>();

    function clearHintTimers(): void {
        if (hintHandle !== 0) {
            clock.clearTimeout(hintHandle);
            hintHandle = 0;
        }
        if (hoverDebounceHandle !== 0) {
            clock.clearTimeout(hoverDebounceHandle);
            hoverDebounceHandle = 0;
        }
        if (hoverHideHandle !== 0) {
            clock.clearTimeout(hoverHideHandle);
            hoverHideHandle = 0;
        }
    }

    /** Shows `key` for `durationMs`, replacing whatever hint was on screen. */
    function displayHint(key: string, durationMs: number): void {
        if (hintHandle !== 0) clock.clearTimeout(hintHandle);
        hintKey.value = key;
        hintHandle = clock.setTimeout(() => {
            hintHandle = 0;
            hintActionLocked = false;
            hintKey.value = null;
        }, durationMs);
    }

    /**
     * Action hint: gameplay keys educate once per page load for 1.2 s, systemic
     * keys answer an action for 2 s, and either of them holds the bar until it
     * retires (`mouseout` cannot cut it short).
     */
    function showHint(key: string): void {
        const gameplay = GAMEPLAY_HINT_KEYS.has(key);
        if (gameplay) {
            if (gameplayHintsShown.has(key)) return;
            gameplayHintsShown.add(key);
        }
        clearHintTimers();
        touchHeld = false;
        hintActionLocked = true;
        displayHint(key, gameplay ? GAMEPLAY_HINT_MS : SYSTEM_HINT_MS);
    }

    /**
     * Hover hint: silent for gameplay keys, 50 ms debounce on entry, 2.5 s display
     * and a 100 ms retreat once the pointer leaves. `immediate` mirrors keyboard
     * focus, which the reference renders without debounce.
     */
    function hoverHint(key: string | null, immediate = false): void {
        if (key !== null && GAMEPLAY_HINT_KEYS.has(key)) return;
        if (hintActionLocked || touchHeld) return;
        if (hoverHideHandle !== 0) {
            clock.clearTimeout(hoverHideHandle);
            hoverHideHandle = 0;
        }

        if (key === null) {
            /** `main` clears the entry debounce on `mouseout`: a pointer that leaves inside the 50 ms window never flashes the hint. */
            if (hoverDebounceHandle !== 0) {
                clock.clearTimeout(hoverDebounceHandle);
                hoverDebounceHandle = 0;
            }
            hoverHideHandle = clock.setTimeout(() => {
                hoverHideHandle = 0;
                if (!hintActionLocked) hintKey.value = null;
            }, HOVER_HIDE_MS);
            return;
        }

        if (hoverDebounceHandle !== 0) {
            clock.clearTimeout(hoverDebounceHandle);
            hoverDebounceHandle = 0;
        }
        const render = (): void => {
            hoverDebounceHandle = 0;
            if (hintActionLocked) return;
            displayHint(key, HOVER_HINT_MS);
        };
        if (immediate || hintKey.value !== null) render();
        else hoverDebounceHandle = clock.setTimeout(render, HOVER_DEBOUNCE_MS);
    }

    /**
     * Touch press owns the bar with no timeout (long press mirrors a held mouse
     * hover); releasing the finger hands over to the regular 2.5 s hover budget.
     */
    function pressHint(key: string): void {
        if (GAMEPLAY_HINT_KEYS.has(key)) return;
        if (hintActionLocked) return;
        clearHintTimers();
        touchHeld = true;
        hintKey.value = key;
    }

    function releaseHint(): void {
        if (!touchHeld) return;
        touchHeld = false;
        if (hintKey.value === null) return;
        displayHint(hintKey.value, HOVER_HINT_MS);
    }

    /**
     * Anti-cheat warning of the synoptophore (`main:src/controller/synop.ts`): the
     * scoreboard shows the sentence for 3 s on its own timer, independent of the
     * status-bar hint.
     */
    function showWarning(key: string): void {
        if (warningHandle !== 0) clock.clearTimeout(warningHandle);
        warning.value = key;
        warningHandle = clock.setTimeout(() => {
            warningHandle = 0;
            warning.value = null;
        }, WARNING_MS);
    }

    function pulseFeedback(kind: 'success' | 'error'): void {
        /** Every pulse owns a full window: a repeated answer restarts the legacy animation instead of inheriting the old deadline. */
        if (pulseHandle !== 0) clock.clearTimeout(pulseHandle);
        feedback.value = kind;
        lastOutcome.value = kind;
        pulseHandle = clock.setTimeout(() => {
            pulseHandle = 0;
            feedback.value = 'none';
        }, FEEDBACK_MS);
    }

    function resetHintState(): void {
        hintKey.value = null;
        warning.value = null;
        hintActionLocked = false;
        touchHeld = false;
        clearHintTimers();
        if (warningHandle !== 0) {
            clock.clearTimeout(warningHandle);
            warningHandle = 0;
        }
        feedback.value = 'none';
        lastOutcome.value = 'none';
    }

    return {
        hintKey,
        warning,
        feedback,
        lastOutcome,
        showHint,
        hoverHint,
        pressHint,
        releaseHint,
        showWarning,
        pulseFeedback,
        resetHintState,
    };
}
