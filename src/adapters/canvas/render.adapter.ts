/**
 * @file render.adapter.ts
 * @description Bridges the render contract to the existing WebGL / 2D engines.
 *
 * This is the only place allowed to build the legacy state object the engines
 * expect. The engines stay untouched; the adapter supplies exactly the fields they
 * read and nothing else.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { renderGabor, drawFusionLockFrame } from '../../engine/gabor-render';
import { drawRandomDotStereogram } from '../../engine/rds-render';
import { drawSynoptophoreTargets } from '../../engine/synop-render';
import { drawFusionTestPattern } from '../../engine/calibration-render';
import { drawIdleState } from './idle';
import type { AppMode } from '../../core/types/clinical';
import type { SettingsV2 } from '../../core/settings/schema';
import type { GaborFrame, RdsFrame, RenderPort, SynopFrame } from '../../ports/render.port';
import type { AppState } from '../../types/clinical';

export interface RenderAdapterOptions {
    readonly gaborCanvas: HTMLCanvasElement | null;
    readonly overlayCanvas: HTMLCanvasElement | null;
    readonly overlayCtx: CanvasRenderingContext2D | null;
    readonly settings: () => SettingsV2;
}

export function createRenderAdapter(options: RenderAdapterOptions): RenderPort {
    const { gaborCanvas, overlayCanvas, overlayCtx, settings } = options;

    /** Structural subset of the legacy state consumed by the engines. */
    const legacyState = (mode: AppMode): AppState => {
        const s = settings();
        return {
            appMode: mode,
            isAnaglyphEnabled: s.hardware.anaglyph,
            redEyeSide: s.hardware.redEyeSide,
            lazyEyeSide: s.hardware.lazyEyeSide,
            strongEyeContrastFactor: s.hardware.strongEyeContrastFactor,
            calibratorLeftR: s.hardware.calibrators.r,
            calibratorRightG: s.hardware.calibrators.g,
            calibratorRightB: s.hardware.calibrators.b,
            synopCalibratorLeftR: s.hardware.synopCalibrators.r,
            synopCalibratorRightG: s.hardware.synopCalibrators.g,
            synopCalibratorRightB: s.hardware.synopCalibrators.b,
            synopStrongEyeContrastFactor: s.synop.strongEyeContrastFactor,
            isCrowdingEnabled: s.gabor.crowding.enabled,
            crowdingMode: s.gabor.crowding.mode,
            flankerDistanceCoeff: s.gabor.crowding.flankerDistance,
            isOrthogonalFlankersEnabled: s.gabor.crowding.orthogonal,
            synopTargetType: s.synop.targetType,
            synopTargetSize: s.synop.targetSize,
            synopShowLazyGrid: s.synop.lazyGrid,
            synopShowStrongGrid: s.synop.strongGrid,
            rdsDotSize: s.rds.dotSize,
            rdsDensity: s.rds.density,
            rdsIsFloating: s.rds.floating,
        } as unknown as AppState;
    };

    return {
        idle(mode: AppMode, fusionLock: boolean): void {
            if (!gaborCanvas || !overlayCanvas || !overlayCtx) return;
            drawIdleState(gaborCanvas, overlayCanvas, overlayCtx, fusionLock);
            void mode;
        },

        gabor(frame: GaborFrame): void {
            if (!gaborCanvas) return;
            renderGabor(
                gaborCanvas,
                null,
                legacyState('gabor'),
                frame.angleDeg,
                frame.contrast,
                frame.flankerContrast,
                frame.frequency,
                frame.sigma,
                frame.offsetX,
                frame.offsetY,
                frame.flankerPhaseOffset,
                frame.aspectRatio,
                frame.hideCentral
            );
            if (overlayCanvas && overlayCtx) {
                // A live loop (flicker, dynamic crowding) and repeated re-flashes call
                // this over and over. Stroke only blends, so an uncleared overlay makes
                // the anti-aliased edges of the fusion-lock frame accumulate coverage
                // and the frame visibly thickens. One clear per painted patch keeps it
                // the same weight as the idle frame.
                overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
                if (settings().gabor.fusionLock) {
                    drawFusionLockFrame(overlayCanvas, overlayCtx, gaborCanvas.width / 256);
                }
            }
        },

        rds(frame: RdsFrame): void {
            if (!overlayCanvas || !overlayCtx) return;
            const state = legacyState('rds');
            state.rdsTargetSide = frame.targetSide;
            state.rdsTargetY = frame.targetY;
            state.rdsDriftX = frame.driftX;
            state.rdsDriftY = frame.driftY;
            state.rdsIsFloating = frame.floating;
            state.rdsDisparity = frame.disparity;
            state.rdsDissolve = frame.dissolve ?? 0;
            state.rdsDotSize = frame.dotSize;
            state.rdsDensity = frame.density;
            drawRandomDotStereogram(overlayCanvas, overlayCtx, state, frame.shuffleNoise, frame.hideShape);
        },

        synop(frame: SynopFrame): void {
            if (!overlayCanvas || !overlayCtx) return;
            const state = legacyState('synoptophore');
            state.synopTargetX = frame.targetX;
            state.synopTargetY = frame.targetY;
            drawSynoptophoreTargets(overlayCanvas, overlayCtx, state, frame.flickerFactor);
        },

        fusionTest(mode: AppMode): void {
            if (!overlayCanvas || !overlayCtx) return;
            drawFusionTestPattern(overlayCanvas, overlayCtx, legacyState(mode));
        },

        resize(): void {
            if (!gaborCanvas || !overlayCanvas) return;
            const rect = gaborCanvas.getBoundingClientRect();
            const dpr = globalThis.devicePixelRatio || 1;
            const size = Math.min(1024, Math.max(1, Math.round(rect.width * dpr)));
            if (gaborCanvas.width === size && gaborCanvas.height === size) return;
            gaborCanvas.width = size;
            gaborCanvas.height = size;
            overlayCanvas.width = size;
            overlayCanvas.height = size;
        },
    };
}

