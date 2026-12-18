/**
 * @file dialogs.ts
 * @description Legacy dialog service of the shell. The service owns the dialog ref and
 * the pending resolver, so the composition root only forwards its four members to the
 * facade. It has no dependencies: no clock, no settings, no store, no audio.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { ref, type Ref } from 'vue';

/**
 * Content of the two legacy dialogs (`main:src/ui/modal.ts`). The reference keeps a
 * single alert node and a single confirm node in the portal layer and rewrites their
 * text on every call; labels travel with the confirmation because the dashboard owns
 * the dictionary.
 */
export interface DialogModel {
    readonly kind: 'alert' | 'confirm';
    readonly title: string;
    readonly text: string;
    readonly yes: string;
    readonly no: string;
}

export interface DialogService {
    dialog: Ref<DialogModel | null>;
    showAlert(title: string, text: string): void;
    askConfirm(title: string, text: string, yes?: string, no?: string): Promise<boolean>;
    resolveDialog(value: boolean): void;
}

export function createDialogService(): DialogService {
    // --- Legacy dialogs ---
    const dialog = ref<DialogModel | null>(null);
    let dialogResolver: ((value: boolean) => void) | null = null;

    /**
     * `main:src/ui/modal.ts → showCustomAlert` and `showCustomConfirm`: the portal
     * has one alert node and one confirm node, so a new dialog replaces whatever is
     * on screen. A confirmation that gets replaced can never be answered and resolves
     * `false`, never leaking a pending promise.
     */
    function showAlert(title: string, text: string): void {
        resolveDialog(false);
        dialog.value = { kind: 'alert', title, text, yes: '', no: '' };
    }

    function askConfirm(title: string, text: string, yes = 'Yes', no = 'Cancel'): Promise<boolean> {
        resolveDialog(false);
        dialog.value = { kind: 'confirm', title, text, yes, no };
        return new Promise<boolean>((resolve) => {
            dialogResolver = resolve;
        });
    }

    function resolveDialog(value: boolean): void {
        const pending = dialogResolver;
        dialogResolver = null;
        dialog.value = null;
        pending?.(value);
    }

    return { dialog, showAlert, askConfirm, resolveDialog };
}
