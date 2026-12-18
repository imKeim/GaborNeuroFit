/**
 * @file press-sound.ts
 * @description One press, one tick: a single delegated listener gives every interface
 * control the same confirmation without wiring 140 handlers by hand.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

/** Everything the interface treats as a pressable control. */
const CONTROL_SELECTOR = 'button, [role="button"]';

/**
 * Controls that already answer a press with a cue of their own. The list is a
 * selector, not a marker attribute, because the DOM parity gate compares `data-*`
 * attributes key by key and the interface markup has to stay identical to `main`.
 *
 * - the five round header buttons and every sheet button tick from their handler,
 *   which also serves the keyboard hotkeys that never raise a click;
 * - the primary trigger, the two answers and the coordinate reset carry clinical
 *   cues (the flash pre-cue, the reinforcement chime, the descending error);
 * - export plays the "saved" chime; add and import play their own confirmation;
 * - a calibration nudge ticks by itself, because a held −/+ must tick once instead
 *   of buzzing every 45 ms of the repeat.
 */
const OWN_CUE_SELECTOR = [
    '#btn-start',
    '#btn-left',
    '#btn-right',
    '#btn-reset',
    '#btn-mute',
    '#btn-pause',
    '#btn-info',
    '#btn-stats',
    '#btn-settings',
    '#btn-timer-toggle',
    '#btn-timer-reset',
    '#btn-add-profile',
    '#btn-import-csv',
    '#btn-export-csv',
    '.close-btn',
    '.nudge-btn',
].join(', ');

function isRefused(control: HTMLElement): boolean {
    return control.hasAttribute('disabled') || control.getAttribute('aria-disabled') === 'true';
}

/**
 * Which control owns this press, or `null` when the press should stay silent.
 *
 * Keyboard handling matters because a `[role="button"]` element never synthesises a
 * click on Enter the way a native button does; a native button is left to that click,
 * so it can never tick twice.
 */
export function pressSoundTarget(event: Event): HTMLElement | null {
    const target = event.target;
    if (!(target instanceof Element)) return null;

    const control = target.closest<HTMLElement>(CONTROL_SELECTOR);
    if (!control) return null;
    if (isRefused(control)) return null;
    if (control.matches(OWN_CUE_SELECTOR)) return null;

    if (event instanceof KeyboardEvent) {
        if (event.repeat) return null;
        if (event.key !== 'Enter' && event.key !== ' ') return null;
        if (control.tagName === 'BUTTON') return null;
    }

    return control;
}

/**
 * Installs the delegated tick. Returns the disposer the shell calls on unmount.
 *
 * Capture phase: a control that stops propagation on its own click must not lose the
 * confirmation.
 */
export function installPressSound(play: () => void): () => void {
    const onPress = (event: Event): void => {
        if (pressSoundTarget(event)) play();
    };

    document.addEventListener('click', onPress, true);
    document.addEventListener('keydown', onPress, true);

    return () => {
        document.removeEventListener('click', onPress, true);
        document.removeEventListener('keydown', onPress, true);
    };
}
