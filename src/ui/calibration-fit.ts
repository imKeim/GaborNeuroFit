/**
 * @file calibration-fit.ts
 * @description Design decision 13: on viewports shorter than the reference the
 * L/R calibration bar rises over the arena and clips its bottom corner anchors.
 * While the test is open the arena is shrunk and pinned to the top of the
 * workspace so it stays above the bar; at the reference viewport it is untouched.
 *
 * The module is framework-free: it only measures the live DOM and writes three
 * inline properties on `#container`. The caller owns the canvas buffer and is
 * notified through `onResize` after any geometry change.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

/**
 * The reference viewport overlaps by 19–20 px by design. A larger overlap means a
 * shorter effective viewport; the margin keeps font metrics from retriggering it.
 */
export const CALIBRATION_FIT_TRIGGER = 24;
/** Breathing room between the fitted arena and the calibration bar. */
export const CALIBRATION_FIT_GAP = 16;
/** The arena never shrinks below this, even if the bar would cover it anyway. */
export const CALIBRATION_FIT_MIN = 140;

export interface CalibrationFit {
    /**
     * Clears any previous inline sizing, measures the live layout and applies the
     * fit only when the sheet actually covers the arena. Safe to call repeatedly:
     * it is the handler for both the calibration toggle and the window resize.
     */
    sync(): void;
    /** Drops the inline sizing and restores the natural arena (unmount path). */
    clear(): void;
}

/** The calibration sheet owns the viewport only while this class is present. */
function isCalibrationOpen(): boolean {
    return document.querySelector('#settings-modal.calibration-mode') !== null;
}

export function createCalibrationFit(onResize: () => void): CalibrationFit {
    function arena(): HTMLElement | null {
        return document.getElementById('container');
    }

    function sheetContent(): HTMLElement | null {
        return document.querySelector('#settings-modal .modal-content');
    }

    function workspace(): HTMLElement | null {
        return document.getElementById('workspace');
    }

    /** Returns true when the element actually carried a fit. */
    function dropInline(element: HTMLElement): boolean {
        const had = element.style.width !== '' || element.style.height !== '' || element.style.alignSelf !== '';
        element.style.removeProperty('width');
        element.style.removeProperty('height');
        element.style.removeProperty('align-self');
        return had;
    }

    function sync(): void {
        const element = arena();
        if (!element) return;

        // The natural size is only visible once our own sizing is gone.
        const dropped = dropInline(element);
        const sheet = sheetContent();
        const host = workspace();

        if (!isCalibrationOpen() || !sheet || !host) {
            if (dropped) onResize();
            return;
        }

        // Reading the boxes forces the layout the removal above invalidated.
        const box = element.getBoundingClientRect();
        const sheetTop = sheet.getBoundingClientRect().top;
        const workspaceTop = host.getBoundingClientRect().top;

        if (box.bottom - sheetTop <= CALIBRATION_FIT_TRIGGER) {
            if (dropped) onResize();
            return;
        }

        // `Math.min` with the measured box keeps a borderline fit from growing the
        // arena past its natural size; the gap formula alone can exceed it.
        const available = Math.max(
            CALIBRATION_FIT_MIN,
            Math.min(Math.round(box.width), Math.round(sheetTop - workspaceTop - CALIBRATION_FIT_GAP))
        );

        element.style.width = `${available}px`;
        element.style.height = `${available}px`;
        element.style.alignSelf = 'flex-start';
        onResize();
    }

    function clear(): void {
        const element = arena();
        if (element && dropInline(element)) onResize();
    }

    return { sync, clear };
}
