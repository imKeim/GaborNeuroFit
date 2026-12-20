/**
 * @file keyboard-modality.ts
 * @description Tracks whether the last interaction came from the keyboard. A select
 * element matches `:focus-visible` even after a mouse click in Chromium, so the
 * keyboard ring is gated by this class instead of the browser heuristic. Pointer
 * input drops the class before the control receives focus; any non-modifier key
 * raises it before the browser moves focus on Tab.
 */

const KEYBOARD_CLASS = 'keyboard-nav';
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'AltGraph']);

export function installKeyboardModality(): () => void {
    const root = document.documentElement;

    const onPointerDown = (): void => {
        root.classList.remove(KEYBOARD_CLASS);
    };

    const onKeyDown = (event: KeyboardEvent): void => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (MODIFIER_KEYS.has(event.key)) return;
        root.classList.add(KEYBOARD_CLASS);
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
        document.removeEventListener('pointerdown', onPointerDown, true);
        window.removeEventListener('keydown', onKeyDown, true);
        root.classList.remove(KEYBOARD_CLASS);
    };
}
