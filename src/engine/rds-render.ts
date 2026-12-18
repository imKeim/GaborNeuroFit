/**
 * @file rds-render.ts
 * @description High-performance mathematical visual engine for 2D/3D Random Dot Stereograms (RDS).
 * Utilizes persistent offscreen byte buffers and zero-interpolation scaling to render 
 * frame-perfect 18Hz boiling static noise, entirely isolating binocular depth extraction.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { AppState } from '../types/clinical';

/**
 * @description Persistent module-level offscreen rendering buffers.
 * 
 * @architecture
 * Re-allocating canvas elements and ImageData arrays inside high-frequency 18Hz animation loops 
 * triggers severe Garbage Collection (GC) CPU spikes and layout stuttering. Encapsulating buffers 
 * into file-level singletons eliminates dynamic heap allocations, keeping rendering silky smooth.
 */
const offscreenCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
if (offscreenCanvas) {
    offscreenCanvas.width = 256;
    offscreenCanvas.height = 256;
}
const offscreenCtx = offscreenCanvas?.getContext('2d') || null;
const imgData = offscreenCtx ? offscreenCtx.createImageData(256, 256) : null;
const pixelBuffer = imgData ? imgData.data : null;

/**
 * @description Persistent binary noise matrix caching slots.
 * 
 * @architecture
 * The background dot matrix must remain perfectly static during a single active trial. 
 * Reshuffling the grid on every frame would introduce visual noise artifacts, defeating foveal focus.
 */
let cachedNoiseGrid: number[][] | null = null;
let cachedGridCols: number = 0;
let cachedGridRows: number = 0;

/**
 * @description Generates a deterministic 2D binary noise matrix of 0s and 1s.
 * 
 * @mathematical
 * Populates a [cols x rows] matrix where values are determined by probability threshold [density].
 * 
 * @param {number} cols - Grid column count.
 * @param {number} rows - Grid row count.
 * @param {number} density - Probability threshold of filled pixels.
 * @returns {number[][]} Generated binary matrix.
 */
function generateNoiseMatrix(cols: number, rows: number, density: number): number[][] {
    const grid: number[][] = [];
    for (let y = 0; y < rows; y++) {
        const row: number[] = [];
        for (let x = 0; x < cols; x++) {
            row.push(Math.random() < density ? 1 : 0);
        }
        grid.push(row);
    }
    return grid;
}

/**
 * @description Opacity of the post-answer melt at a normalised radius of the shape.
 *
 * The melt front walks from the square's outer edge (radius 1) to its centre
 * (radius 0) with a soft feather, so the coloured fringe erodes in place instead
 * of sliding to one side. At `dissolve = 1` the whole shape has become the anchor
 * noise, whatever the radius.
 *
 * @param {number} radius - 0 at the shape centre, 1 at its outer edge.
 * @param {number} dissolve - 0 keeps the shape, 1 leaves plain noise.
 */
export function rdsDissolveOpacity(radius: number, dissolve: number): number {
    const p = Math.max(0, Math.min(1, dissolve));
    if (p <= 0) return 0;
    const mixed = (p * 1.6 - (1 - radius)) / 0.4;
    return Math.max(0, Math.min(1, mixed));
}

/**
 * @description Renders a complete, calibrated Random Dot Stereogram (RDS) onto the transparent overlay canvas.
 *
 * @clinical 
 * - Ocular Disparity Mapping: Binocular depth is computed in the secondary visual cortex (V2) by disparity-tuned
 *   neurons calculating the horizontal phase shift between left and right retinas.
 * - Anti-Cheat Toroidal Wrapping: To prevent the brain from resolving the target's boundary monocularly 
 *   (without 3D glasses) via texture seams, the shifted pixels are wrapped around using modulo torus arithmetic.
 * - Ocular Subpixel Isolation: Directs the left eye's noise to the sRGB Red subpixel channel (calibratorLeftR) 
 *   and the right eye's noise to the sRGB Green/Blue channels (calibratorRightG/B), ensuring zero optical 
 *   crosstalk under Red-Cyan absorption filters.
 * - Zero-Interpolation Scaling: Setting ctx.imageSmoothingEnabled = false prevents browser-native interpolations
 *   from blurring dot edges. Blurred edges introduce contrast cues, allowing monocular cheating.
 * 
 * @mathematical
 * - Left Eye horizontal shift wrapping formula: leftX = (gx - disparity + cols) % cols.
 * - Right Eye coordinates are unshifted (gx) to act as the static spatial anchor.
 * - Scales target size down to 28% inside tracking mode to expand bouncing boundaries.
 * 
 * @param {HTMLCanvasElement | null} canvas - The primary drawing canvas.
 * @param {CanvasRenderingContext2D | null} ctx - The active 2D rendering context of the transparent overlay canvas.
 * @param {AppState} state - The global store state container.
 * @param {boolean} shuffleNoise - If true, regenerates the random noise pattern.
 * @param {boolean} hideShape - If true, forces disparity to zero, rendering flat uniform noise.
 */
export function drawRandomDotStereogram(
    canvas: HTMLCanvasElement | null,
    ctx: CanvasRenderingContext2D | null,
    state: AppState,
    shuffleNoise: boolean = false,
    hideShape: boolean = false
): void {
    if (!canvas || !ctx || !offscreenCanvas || !offscreenCtx || !pixelBuffer || !imgData) return;

    const dotSize = state.rdsDotSize;
    const cols = Math.floor(256 / dotSize);
    const rows = Math.floor(256 / dotSize);

    // Regenerate and cache the binary noise grid only on demand
    if (!cachedNoiseGrid || shuffleNoise || cols !== cachedGridCols || rows !== cachedGridRows) {
        cachedNoiseGrid = generateNoiseMatrix(cols, rows, state.rdsDensity);
        cachedGridCols = cols;
        cachedGridRows = rows;
    }

    // Symmetrically scale target size (smaller 28% inside tracking mode to expand bouncing margins)
    const squareSize = state.rdsIsFloating ? Math.floor(cols * 0.28) : Math.floor(cols * 0.375);
    const halfSquare = Math.floor(squareSize / 2);

    // Symmetrically offset target square from the SSoT parameters (including smooth dynamic drift)
    const targetYOffset = state.rdsTargetY + state.rdsDriftY;
    const centerY = Math.max(halfSquare + 1, Math.min(rows - halfSquare - 2, Math.floor(rows / 2) + targetYOffset));

    const driftXOffset = state.rdsDriftX;
    const halfCols = Math.floor(cols / 2);

    let centerX = 0;
    if (state.rdsTargetSide === 'right') {
        centerX = Math.floor(cols * 0.72) + driftXOffset;
        centerX = Math.max(halfCols + halfSquare + 1, Math.min(cols - halfSquare - 2, centerX));
    } else {
        centerX = Math.floor(cols * 0.28) + driftXOffset;
        centerX = Math.max(halfSquare + 1, Math.min(halfCols - halfSquare - 1, centerX));
    }

    const minX = centerX - halfSquare;
    const maxX = centerX + halfSquare;
    const minY = centerY - halfSquare;
    const maxY = centerY + halfSquare;

    const disparity = hideShape ? 0 : state.rdsDisparity;
    const dissolve = hideShape ? 1 : Math.max(0, Math.min(1, state.rdsDissolve ?? 0));
    // Split the disparity between the eyes instead of shifting only the left one:
    // the fringe then converges on the shape's own centre as it melts, so the
    // animation no longer reads as one fixed direction. The relative shift — the
    // depth cue — stays exactly `disparity`.
    const leftShift = Math.ceil(disparity / 2);
    const rightShift = disparity - leftShift;

    for (let py = 0; py < 256; py++) {
        const gy = Math.min(rows - 1, Math.floor(py / dotSize));

        for (let px = 0; px < 256; px++) {
            const gx = Math.min(cols - 1, Math.floor(px / dotSize));

            const isInside = (gx >= minX && gx < maxX && gy >= minY && gy < maxY);

            let leftX = gx;
            let rightX = gx; // Right eye was the static anchor before the melt was split.
            let melt = 0;

            if (isInside) {
                // Toroidal wrapping prevents ghosting edges
                leftX = (gx - leftShift + cols) % cols;
                rightX = (gx + rightShift) % cols;
                if (dissolve > 0) {
                    const radius = Math.min(1, Math.max(Math.abs(gx - centerX), Math.abs(gy - centerY)) / halfSquare);
                    melt = rdsDissolveOpacity(radius, dissolve);
                }
            }

            let leftDot = cachedNoiseGrid[gy][leftX];
            let rightDot = cachedNoiseGrid[gy][rightX];

            if (melt > 0) {
                // Blend both eyes toward the anchor noise: the shape loses its
                // coloured fringe without moving an inch.
                const anchor = cachedNoiseGrid[gy][gx];
                leftDot += (anchor - leftDot) * melt;
                rightDot += (anchor - rightDot) * melt;
            }

            // The red lens decides which physical eye receives the red channel.
            // Route the two eyes' noise fields through the channels that eye can
            // actually see; without this the pills are dead in the stereogram.
            const redLensOnLeft = state.redEyeSide !== 'right';
            const redDot = redLensOnLeft ? leftDot : rightDot;
            const cyanDot = redLensOnLeft ? rightDot : leftDot;

            const leftR = state.calibratorLeftR;
            const rightG = state.calibratorRightG;
            const rightB = state.calibratorRightB;

            // Strict subpixel math preventing UInt8 overflow
            const rVal = Math.max(0, Math.min(255, Math.round(127 + (redDot * 2 - 1) * (leftR - 127))));
            const gVal = Math.max(0, Math.min(255, Math.round(127 + (cyanDot * 2 - 1) * (rightG - 127))));
            const bVal = Math.max(0, Math.min(255, Math.round(127 + (cyanDot * 2 - 1) * (rightB - 127))));

            const idx = (py * 256 + px) * 4;
            pixelBuffer[idx] = rVal;
            pixelBuffer[idx + 1] = gVal;
            pixelBuffer[idx + 2] = bVal;
            pixelBuffer[idx + 3] = 255;
        }
    }

    offscreenCtx.putImageData(imgData, 0, 0);

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.imageSmoothingEnabled = false;
    // @ts-ignore - Browser specific extensions
    if (ctx.msImageSmoothingEnabled !== undefined) ctx.msImageSmoothingEnabled = false;
    // @ts-ignore - Browser specific extensions
    if (ctx.webkitImageSmoothingEnabled !== undefined) ctx.webkitImageSmoothingEnabled = false;

    ctx.drawImage(offscreenCanvas, 0, 0, canvas.width, canvas.height);
    ctx.restore();
}