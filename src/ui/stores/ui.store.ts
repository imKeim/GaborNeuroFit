/**
 * @file ui.store.ts
 * @description Interface-only state: which overlay is open. Clinical state never
 * lives here.
 */

import { defineStore } from 'pinia';
import { ref } from 'vue';

export type ShellOverlay = 'settings' | 'stats' | 'info' | null;

export const useShellUi = defineStore('shellUi', () => {
    const overlay = ref<ShellOverlay>(null);

    function open(next: Exclude<ShellOverlay, null>): void {
        overlay.value = next;
    }

    function close(): void {
        overlay.value = null;
    }

    return { overlay, open, close };
});
