/**
 * @file useHotkeys.ts
 * @description Keyboard contract of the shell. Physical keys are translated into
 * session actions; layout-independent bindings keep the same keys on RU and EN.
 */

import { onBeforeUnmount, onMounted } from 'vue';

/** The three top-bar sheets of `TopBar.vue`: handbook, dashboard, settings. */
export type HotkeyPanel = 'info' | 'stats' | 'settings';

export interface HotkeyActions {
    primary(): void;
    answer(direction: 'left' | 'right'): void;
    togglePause(): void;
    toggleMute(): void;
    /** `main:src/ui/controls.ts:342`: the `[R]` of `#btn-reset`. The session decides. */
    resetDeviation(): void;
    closeOverlay(): void;
    isOverlayOpen(): boolean;
    openPanel(panel: HotkeyPanel): void;
    /** Mirrors `hud.<panel>.disabled`: the key dies where the button is greyed. */
    isPanelEnabled(panel: HotkeyPanel): boolean;
}

const LEFT_KEYS = ['arrowleft', 'a', 'ф'];
const RIGHT_KEYS = ['arrowright', 'd', 'в'];
const PAUSE_KEYS = ['p', 'з'];
const MUTE_KEYS = ['m', 'ь'];
/** Reset deviation of the synoptophore, the `[R]` the reset button promises. */
const RESET_KEYS = ['r', 'к'];

/**
 * Panel keys by physical position, so the same finger works on both layouts. `d`
 * (choose right) and `p` (pause) are taken; `s` sits free because the start/next
 * trigger is Space/Enter.
 */
const PANEL_KEYS: ReadonlyArray<readonly [HotkeyPanel, readonly string[]]> = [
    ['info', ['h', 'р']],
    ['stats', ['s', 'ы']],
    ['settings', [',', 'б']],
];

/**
 * `main:src/ui/controls.ts:313-317` guards only real text entry: `text`/`search`
 * inputs and textareas (plus an editable host). A range slider or a button owns no
 * text, so it must not swallow the global hotkeys — the legacy build let Escape and
 * the tuning keys through while a calibration slider had focus.
 */
function isTextEntry(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    if (target.tagName === 'TEXTAREA') return true;
    if (target instanceof HTMLInputElement) return target.type === 'text' || target.type === 'search';
    return false;
}

/**
 * `main:src/ui/controls.ts:353-357`: a focused button other than the primary
 * trigger keeps its native Space/Enter activation. Starting a trial from under a
 * focused HUD control would mean the button never fires and the shell acts behind
 * the user's back.
 */
function isFocusedButtonOtherThanStart(): boolean {
    const active = document.activeElement;
    return active instanceof HTMLButtonElement && active.id !== 'btn-start';
}

export function useHotkeys(actions: HotkeyActions): void {
    const onKeyDown = (event: KeyboardEvent): void => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;

        const key = event.key.toLowerCase();

        // Escape is handled before the text guard, exactly as `main` does: a modal
        // must be closable no matter which control inside it has focus.
        if (key === 'escape') {
            if (actions.isOverlayOpen()) actions.closeOverlay();
            return;
        }

        if (isTextEntry(event.target)) return;

        if (actions.isOverlayOpen()) return;

        for (const [panel, keys] of PANEL_KEYS) {
            if (!keys.includes(key)) continue;
            if (!actions.isPanelEnabled(panel)) return;
            event.preventDefault();
            actions.openPanel(panel);
            return;
        }

        if (PAUSE_KEYS.includes(key)) {
            event.preventDefault();
            actions.togglePause();
            return;
        }

        if (MUTE_KEYS.includes(key)) {
            event.preventDefault();
            actions.toggleMute();
            return;
        }

        // The binding is global like every other key in this file; the machine is the
        // authority and `session.resetTarget()` refuses outside `synoptophore`/`aligning`
        // (and `moveTargetTo` refuses while paused), as `main:src/app.ts:477` does.
        if (RESET_KEYS.includes(key)) {
            event.preventDefault();
            actions.resetDeviation();
            return;
        }

        if (LEFT_KEYS.includes(key)) {
            event.preventDefault();
            actions.answer('left');
            return;
        }

        if (RIGHT_KEYS.includes(key)) {
            event.preventDefault();
            actions.answer('right');
            return;
        }

        if (key === ' ' || key === 'enter') {
            // The focused button activates itself; `#btn-start` needs the explicit
            // path because `preventDefault` suppresses its native click.
            if (isFocusedButtonOtherThanStart()) return;
            event.preventDefault();
            actions.primary();
        }
    };

    onMounted(() => window.addEventListener('keydown', onKeyDown));
    onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown));
}
