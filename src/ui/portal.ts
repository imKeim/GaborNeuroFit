/**
 * @file portal.ts
 * @description Shared dialog portal of the legacy shell: the behaviour of
 * `main:src/ui/modal.ts → openModal / closeModal`, centralised so that every
 * modal in `aside#modal-layer` uses it instead of re-implementing it.
 *
 * @a11y
 * - Tab is trapped inside the dialog that sits on top of the stack.
 * - The background wrapper is made `inert` while a dialog is open, so its controls
 *   leave both the focus order and the accessibility tree instead of being only
 *   masked with `aria-hidden`.
 * - Focus returns to the element that opened the dialog, without animating the
 *   status bar on the way back.
 *
 * Ownership: this module is the single writer of `body.modal-is-open`. A stack
 * rather than a plain boolean, because the legacy dialogs open on top of the
 * dashboard (and of the settings sheet) and closing one of them must not drop
 * the blur that the other still needs.
 */

const FOCUSABLE_SELECTORS = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** @description Reference tick of the hand-off: the dialog itself takes focus at once. */
const FOCUS_HAND_OFF_DELAY_MS = 50;
/** @description A cold load can keep the first control unreachable longer than one tick. */
const FOCUS_HAND_OFF_TIMEOUT_MS = 500;

interface PortalEntry {
    readonly root: HTMLElement;
    readonly previous: HTMLElement | null;
    timer: number;
    readonly onKeyDown: (event: KeyboardEvent) => void;
    readonly onFocusIn: (event: FocusEvent) => void;
}

/** Open dialogs, bottom to top: the last entry is the one that traps focus. */
const stack: PortalEntry[] = [];

/** @description Only controls the user can actually reach take part in the cycle. */
function visibleFocusables(root: HTMLElement): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS)).filter(
        (element) => element.offsetWidth > 0 && element.offsetHeight > 0,
    );
}

/** @description One owner for the backdrop class and the inert background. */
function syncBackground(): void {
    const open = stack.length > 0;
    document.body.classList.toggle('modal-is-open', open);
    const wrapper = document.getElementById('app-wrapper');
    wrapper?.toggleAttribute('inert', open);
}

/**
 * @description Opens a dialog: remembers the trigger, masks the background,
 * traps Tab inside the dialog and hands it the focus (`main:openModal`).
 */
export function openDialog(root: HTMLElement | null): void {
    if (!root) return;
    if (stack.some((entry) => entry.root === root)) return;

    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Blur first: the background button must not keep focus while it is masked.
    previous?.blur();

    const entry: PortalEntry = {
        root,
        previous,
        timer: 0,
        onKeyDown(event: KeyboardEvent) {
            if (event.key !== 'Tab') return;

            const focusable = visibleFocusables(root);
            if (focusable.length === 0) {
                event.preventDefault();
                return;
            }

            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey) {
                if (document.activeElement === first) {
                    last.focus();
                    event.preventDefault();
                }
            } else if (document.activeElement === last) {
                first.focus();
                event.preventDefault();
            }
        },
        onFocusIn(event: FocusEvent) {
            // Only the top dialog may pull focus back; the ones behind it stay inert
            // while a confirm or an alert is in front of them.
            if (stack[stack.length - 1] !== entry) return;
            if (event.target && !root.contains(event.target as Node)) {
                event.stopImmediatePropagation();
                visibleFocusables(root)[0]?.focus();
            }
        },
    };

    stack.push(entry);
    syncBackground();

    // The dialog gets the focus immediately (its 1 px focus ring is part of the
    // reference frame), the first control one tick later, as `main` does. A cold
    // load can still keep that control `visibility: hidden` (the entrance
    // transition), and a hidden button silently refuses focus — so keep offering
    // the hand-off on the same 50 ms frame until it arrives, the user picks a
    // control, the dialog closes or the budget is spent.
    root.addEventListener('keydown', entry.onKeyDown);
    document.addEventListener('focusin', entry.onFocusIn, true);
    root.focus();

    const deadline = performance.now() + FOCUS_HAND_OFF_TIMEOUT_MS;
    const handOff = (): void => {
        // The budget is spent: never touch the focus after the last allowed tick.
        if (performance.now() >= deadline) return;

        // Closed, or another dialog now traps above this one: its own hand-off wins.
        if (stack[stack.length - 1] !== entry) return;

        const active = document.activeElement;
        // The user has already reached a control inside the dialog: never steal it.
        if (active && active !== root && root.contains(active)) return;

        const first = visibleFocusables(root)[0];
        if (first) {
            first.focus();
            if (document.activeElement === first) return;
        }

        entry.timer = window.setTimeout(handOff, FOCUS_HAND_OFF_DELAY_MS);
    };
    entry.timer = window.setTimeout(handOff, FOCUS_HAND_OFF_DELAY_MS);
}

/**
 * @description Closes a dialog: drops the mask when nothing is left, removes the
 * trap and gives the focus back to the trigger (`main:closeModal`).
 */
export function closeDialog(root: HTMLElement | null): void {
    if (!root) return;
    const index = stack.findIndex((entry) => entry.root === root);
    if (index === -1) return;

    const [entry] = stack.splice(index, 1);
    window.clearTimeout(entry.timer);
    root.removeEventListener('keydown', entry.onKeyDown);
    document.removeEventListener('focusin', entry.onFocusIn, true);

    syncBackground();

    if (!entry.previous) return;
    const statusBar = document.getElementById('mode-status-bar');
    statusBar?.classList.add('no-transition');
    entry.previous.focus();
    if (statusBar) {
        requestAnimationFrame(() => {
            statusBar.classList.remove('no-transition');
        });
    }
}
