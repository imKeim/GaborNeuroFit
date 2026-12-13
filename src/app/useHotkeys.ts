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
    /** The sheet in front of the arena right now; the panel key toggles it. */
    activeSheet(): HotkeyPanel | null;
    /** A real dialog or the L/R fusion test owns the screen: every panel key dies. */
    modalBlocksHotkeys(): boolean;
    openPanel(panel: HotkeyPanel): void;
    /** Mirrors `hud.<panel>.disabled`: the key dies where the button is greyed. */
    isPanelEnabled(panel: HotkeyPanel): boolean;
    /** True only while the synoptophore target may be nudged. */
    canMoveTarget(): boolean;
    moveTarget(dx: number, dy: number): void;
}

const LEFT_KEYS = ['arrowleft', 'a', 'ф'];
const RIGHT_KEYS = ['arrowright', 'd', 'в'];
/** Hold tables of `main:src/ui/controls.ts:81-84`: the same finger moves the target. */
const MOVE_UP_KEYS = ['arrowup', 'w', 'ц'];
const MOVE_DOWN_KEYS = ['arrowdown', 's', 'ы'];
const MOVEMENT_KEYS = [...LEFT_KEYS, ...RIGHT_KEYS, ...MOVE_UP_KEYS, ...MOVE_DOWN_KEYS];
const PAUSE_KEYS = ['p', 'з'];
const MUTE_KEYS = ['m', 'ь'];
/** Reset deviation of the synoptophore, the `[R]` the reset button promises. */
const RESET_KEYS = ['r', 'к'];

/**
 * Panel keys by physical position, so the same finger works on both layouts. `d`
 * (choose right) and `p` (pause) are taken; `s` belongs to the held movement of the
 * synoptophore, so the dashboard sits on `c`.
 */
const PANEL_KEYS: ReadonlyArray<readonly [HotkeyPanel, readonly string[]]> = [
    ['info', ['h', 'р']],
    ['stats', ['c', 'с']],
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
    /**
     * Virtual game loop of `main:src/ui/controls.ts:66-120`: the pressed set is the
     * state, one immediate step lands, then a 250 ms delay hands over to a 20 Hz
     * interval. Timers are ids kept out of the reactive graph.
     */
    const pressed = new Set<string>();
    let holdDelay = 0;
    let holdInterval = 0;

    function heldStep(): void {
        // A lock, a slip or an early exit must silence the loop without a keyup.
        if (!actions.canMoveTarget()) return;
        const down = (keys: readonly string[]): number => (keys.some((key) => pressed.has(key)) ? 1 : 0);
        const dx = down(RIGHT_KEYS) - down(LEFT_KEYS);
        const dy = down(MOVE_DOWN_KEYS) - down(MOVE_UP_KEYS);
        if (dx !== 0 || dy !== 0) actions.moveTarget(dx, dy);
    }

    function stopHold(): void {
        if (holdDelay !== 0) {
            window.clearTimeout(holdDelay);
            holdDelay = 0;
        }
        if (holdInterval !== 0) {
            window.clearInterval(holdInterval);
            holdInterval = 0;
        }
    }

    function startHold(): void {
        heldStep();
        if (holdDelay !== 0 || holdInterval !== 0) return;
        holdDelay = window.setTimeout(() => {
            holdDelay = 0;
            holdInterval = window.setInterval(heldStep, 50);
        }, 250);
    }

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

        if (actions.modalBlocksHotkeys()) return;

        for (const [panel, keys] of PANEL_KEYS) {
            if (!keys.includes(key)) continue;
            // The OS auto-repeat of a held key must not flicker the sheet.
            if (event.repeat) return;
            if (actions.activeSheet() === panel) {
                event.preventDefault();
                actions.closeOverlay();
                return;
            }
            if (!actions.isPanelEnabled(panel)) return;
            event.preventDefault();
            actions.openPanel(panel);
            return;
        }

        if (actions.isOverlayOpen()) return;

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

        // `main:src/ui/controls.ts:323-340`: while the target is movable the held
        // keys move it and stop answering. Elsewhere the same letters keep their
        // old meaning, and `w`/`s`/`ц`/`ы` are inert.
        if (actions.canMoveTarget() && MOVEMENT_KEYS.includes(key)) {
            event.preventDefault();
            if (!pressed.has(key)) {
                pressed.add(key);
                startHold();
            }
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

    const onKeyUp = (event: KeyboardEvent): void => {
        if (!pressed.delete(event.key.toLowerCase())) return;
        if (pressed.size === 0) stopHold();
    };

    /** A lost focus never reports keyup: drop the set and both timers together. */
    const onBlur = (): void => {
        pressed.clear();
        stopHold();
    };

    onMounted(() => {
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        window.addEventListener('blur', onBlur);
    });
    onBeforeUnmount(() => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        pressed.clear();
        stopHold();
    });
}
