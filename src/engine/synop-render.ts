/**
 * @file synop-render.ts
 * @description 2D Synoptophore target rendering subsystem.
 * Implements a digital version of a classic orthoptic device used for diagnosing and 
 * treating strabismus (squint) by training sensory fusion and motor vergence reserves.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { drawFusionLockFrame } from './gabor-render';
import type { AppState } from '../types/clinical';

/**
 * Grid geometry lives in the fixed 256-unit virtual canvas. The weak eye's grid is
 * a touch thicker than the strong eye's so it stays the dominant guide at exact
 * overlap; the cutout stroke is wider/longer than the weak dashes so the strong
 * grid's anti-aliased edge and dash caps are erased beneath the weak eye.
 */
const GRID_CORNERS = [
    [8, 8],
    [248, 8],
    [8, 248],
    [248, 248],
] as const;
const GRID_DASH: readonly number[] = [2, 5];
const STRONG_GRID_WIDTH = 2.5;
const LAZY_GRID_WIDTH = 2.8;
const LAZY_CUTOUT_WIDTH = 3.8;
const LAZY_CUTOUT_EXTEND = 0.75;
const LAZY_CUTOUT_DASH: readonly number[] = [2 + 2 * LAZY_CUTOUT_EXTEND, 5 - 2 * LAZY_CUTOUT_EXTEND];

/** Traces the four dashed guides from the corners to the target, optionally extended. */
function traceGrid(ctx: CanvasRenderingContext2D, targetX: number, targetY: number, extend = 0): void {
    ctx.beginPath();
    for (const [cornerX, cornerY] of GRID_CORNERS) {
        const dx = targetX - cornerX;
        const dy = targetY - cornerY;
        const length = Math.hypot(dx, dy) || 1;
        const ux = dx / length;
        const uy = dy / length;
        ctx.moveTo(cornerX - ux * extend, cornerY - uy * extend);
        ctx.lineTo(targetX + ux * extend, targetY + uy * extend);
    }
}

/**
 * @description Master mathematical renderer for optometric vergence targets.
 *
 * @clinical
 * - Dissociated Target Presentation: Translates the digital strabismus deviation vector 
 *   (synopTargetX / Y) into decoupled color-channel targets (Dichoptic presentation).
 * - Alpha-Resonance stroboscopy: If flicker is active, it runs a counter-phase 10Hz oscillation 
 *   on the lazy eye target, pulsing it against the SSoT Neutral Gray background (127 sRGB). 
 * - Constant Luminance Maintenance: The stroboscopic interpolation ensures that the average 
 *   pixel luminance remains constant, preventing the pupillary light reflex (pupil constriction/dilation) 
 *   which would otherwise lead to rapid ocular fatigue and accommodative micro-fluctuations.
 * 
 * @mathematical
 * - Performs linear interpolation (LERP) of channel intensities using the [factor] parameter.
 * - Symmetrically attenuates the strong eye's color mapping towards neutral gray (127) 
 *   using synopStrongEyeContrastFactor to equalize interocular suppression.
 * 
 * @param {HTMLCanvasElement | null} canvas - Target canvas for rendering.
 * @param {CanvasRenderingContext2D | null} ctx - 2D context of the overlay canvas.
 * @param {AppState} state - Global application state.
 * @param {number} factor - Interpolation factor for flicker animation [-1.0 to 1.0]. Defaults to 1.0.
 */
export function drawSynoptophoreTargets(
    canvas: HTMLCanvasElement | null,
    ctx: CanvasRenderingContext2D | null,
    state: AppState,
    factor: number = 1.0
): void {
    if (!canvas || !ctx) return;

    const scale = canvas.width / 256.0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    const cx = 128;
    const cy = 128;

    const r = state.synopCalibratorLeftR;
    const g = state.synopCalibratorRightG;
    const b = state.synopCalibratorRightB;

    const isLazyRed = (state.lazyEyeSide === state.redEyeSide);

    // Fade strong eye colors towards neutral gray (127) using the independent Synoptophore contrast factor balancer
    const strongFactor = state.synopStrongEyeContrastFactor;

    // Resolve pure channel attenuations for non-lazy channels
    const r_attenuated = isLazyRed ? r : Math.round(127 + (r - 127) * strongFactor);
    const g_attenuated = isLazyRed ? Math.round(127 + (g - 127) * strongFactor) : g;
    const b_attenuated = isLazyRed ? Math.round(127 + (b - 127) * strongFactor) : b;

    // Clinical: Counter-phase interpolation (resonance flicker) for the lazy eye target
    const flickerFactor = factor;

    const r_lazy = isLazyRed ? Math.max(0, Math.min(255, Math.round(127 + (r - 127) * flickerFactor))) : r_attenuated;
    const g_lazy = isLazyRed ? g_attenuated : Math.max(0, Math.min(255, Math.round(127 + (g - 127) * flickerFactor)));
    const b_lazy = isLazyRed ? b_attenuated : Math.max(0, Math.min(255, Math.round(127 + (b - 127) * flickerFactor)));

    const lazyColor = isLazyRed ? `rgb(${r_lazy}, 127, 127)` : `rgb(127, ${g_lazy}, ${b_lazy})`;
    const strongColor = isLazyRed ? `rgb(127, ${g_attenuated}, ${b_attenuated})` : `rgb(${r_attenuated}, 127, 127)`;

    const tx = state.synopTargetX;
    const ty = state.synopTargetY;

    const lx = cx + tx;
    const ly = cy + ty;

    // Render spatial coordinate guidelines if enabled to assist initial target capture
    if (state.synopShowStrongGrid || state.synopShowLazyGrid) {
        if (state.synopShowStrongGrid) {
            ctx.save();
            ctx.globalCompositeOperation = 'source-over';
            ctx.setLineDash([...GRID_DASH]);
            ctx.lineCap = 'butt';
            ctx.lineWidth = STRONG_GRID_WIDTH;
            ctx.strokeStyle = strongColor;
            traceGrid(ctx, cx, cy);
            ctx.stroke();
            ctx.restore();
        }

        if (state.synopShowLazyGrid) {
            // The weak eye's guide is drawn last and is a touch thicker. When both
            // grids are on, first clear the strong grid under a slightly wider/longer
            // weak footprint: on exact alignment the anti-aliased fringe and dash
            // caps of the strong channel would otherwise tint the weak dashes.
            if (state.synopShowStrongGrid) {
                ctx.save();
                ctx.globalCompositeOperation = 'destination-out';
                ctx.setLineDash([...LAZY_CUTOUT_DASH]);
                ctx.lineCap = 'butt';
                ctx.lineWidth = LAZY_CUTOUT_WIDTH;
                ctx.strokeStyle = '#000';
                traceGrid(ctx, lx, ly, LAZY_CUTOUT_EXTEND);
                ctx.stroke();
                ctx.restore();
            }

            ctx.save();
            ctx.globalCompositeOperation = 'source-over';
            ctx.setLineDash([...GRID_DASH]);
            ctx.lineCap = 'butt';
            ctx.lineWidth = LAZY_GRID_WIDTH;
            ctx.strokeStyle = lazyColor;
            traceGrid(ctx, lx, ly);
            ctx.stroke();
            ctx.restore();
        }
    }

    const size = state.synopTargetSize;
    const lineWidth = Math.max(3, Math.round(size * 0.09));

    const dotRadius = size * 0.12;
    const crossHalf = size * 0.15;

    // Branch rendering based on target geometry preset
    if (state.synopTargetType === 'cross-square') {
        // Clinical 'Cross & Square' dissociation pattern
        ctx.strokeStyle = strongColor;
        ctx.lineWidth = lineWidth;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - crossHalf, cy);
        ctx.lineTo(cx + crossHalf, cy);
        ctx.moveTo(cx, cy - crossHalf);
        ctx.lineTo(cx, cy + crossHalf);
        ctx.stroke();

        ctx.strokeStyle = lazyColor;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.rect(lx - size, ly - size, size * 2, size * 2);
        ctx.stroke();

    } else {
        // Clinical 'Ring & Dot' dissociation pattern
        ctx.fillStyle = strongColor;
        ctx.beginPath();
        ctx.arc(cx, cy, dotRadius, 0, 2 * Math.PI);
        ctx.fill();

        ctx.strokeStyle = lazyColor;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.arc(lx, ly, size, 0, 2 * Math.PI);
        ctx.stroke();
    }

    // Render persistent zero-disparity stabilization frame
    drawFusionLockFrame(canvas, ctx, scale);

    ctx.restore();
}