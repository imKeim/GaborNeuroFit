/**
 * @file idle.ts
 * @description Neutral resting state of the arena: sRGB gray on the WebGL canvas,
 * cleared overlay, optional stabilization frame. Lives in the adapter layer because
 * it touches both canvas contexts.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { drawFusionLockFrame } from '../../engine/gabor-render';

export function drawIdleState(
    gaborCanvas: HTMLCanvasElement,
    overlayCanvas: HTMLCanvasElement,
    overlayCtx: CanvasRenderingContext2D,
    isFusionLockEnabled: boolean
): void {
    const gl = (gaborCanvas.getContext('webgl') || gaborCanvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;

    if (gl) {
        gl.clearColor(0.498, 0.498, 0.498, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
    } else {
        const context = gaborCanvas.getContext('2d');
        if (context) {
            context.clearRect(0, 0, gaborCanvas.width, gaborCanvas.height);
            context.fillStyle = '#7f7f7f';
            context.fillRect(0, 0, gaborCanvas.width, gaborCanvas.height);
        }
    }

    overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

    if (isFusionLockEnabled) {
        const scale = gaborCanvas.width / 256.0;
        drawFusionLockFrame(overlayCanvas, overlayCtx, scale);
    }
}
