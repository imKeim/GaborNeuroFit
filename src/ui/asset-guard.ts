/**
 * @file asset-guard.ts
 * @description Stops the shell's decorative artwork (Twemoji icons, the Pomodoro
 * tomato and other images) from being downloaded, dragged or opened in a browser
 * context menu on a long press. Text fields and links keep their native menu.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

const NATIVE_MENU_SELECTOR = [
    'input[type="text"]',
    'input:not([type])',
    'textarea',
    '[contenteditable="true"]',
    'a[href]',
].join(', ');

function keepsNativeMenu(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest(NATIVE_MENU_SELECTOR) !== null;
}

/** Installs the document guards. Returns the disposer the shell calls on unmount. */
export function installAssetGuard(): () => void {
    const onContextMenu = (event: MouseEvent): void => {
        if (!keepsNativeMenu(event.target)) event.preventDefault();
    };
    const onDragStart = (event: DragEvent): void => {
        if (!keepsNativeMenu(event.target)) event.preventDefault();
    };

    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('dragstart', onDragStart);

    return () => {
        document.removeEventListener('contextmenu', onContextMenu);
        document.removeEventListener('dragstart', onDragStart);
    };
}
