/**
 * @file render.port.ts
 * @description Drawing contract between the session layer and the canvas engine.
 * Frames carry only per-trial values; persistent optical settings are read by the
 * adapter, so the core never sees calibration channels or eye routing.
 */

import type { AppMode, EyeSide } from '../core/types/clinical';

export interface GaborFrame {
    readonly angleDeg: number;
    readonly contrast: number;
    readonly flankerContrast: number;
    readonly frequency: number;
    readonly sigma: number;
    readonly offsetX: number;
    readonly offsetY: number;
    readonly flankerPhaseOffset: number;
    readonly aspectRatio: number;
    readonly hideCentral: boolean;
}

export interface RdsFrame {
    readonly disparity: number;
    readonly dotSize: number;
    readonly density: number;
    readonly targetSide: EyeSide;
    readonly targetY: number;
    readonly driftX: number;
    readonly driftY: number;
    readonly floating: boolean;
    readonly shuffleNoise: boolean;
    readonly hideShape: boolean;
    /** Post-answer melt, 0 = intact shape, 1 = fully dissolved into the field. */
    readonly dissolve?: number;
}

export interface SynopFrame {
    readonly targetX: number;
    readonly targetY: number;
    readonly flickerFactor: number;
}

export interface RenderPort {
    /** Paints the neutral resting state; the fusion frame is optional. */
    idle(mode: AppMode, fusionLock: boolean): void;
    gabor(frame: GaborFrame): void;
    rds(frame: RdsFrame): void;
    synop(frame: SynopFrame): void;
    /** L/R dichoptic calibration card. */
    fusionTest(mode: AppMode): void;
    /** Resizes the backing stores to the device pixel ratio. */
    resize(): void;
}
