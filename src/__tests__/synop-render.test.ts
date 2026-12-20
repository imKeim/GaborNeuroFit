/**
 * @file synop-render.test.ts
 * @description Drawing order of the synoptophore targets: the weak eye's grid
 * must stay on top of the strong eye's grid so the strong channel never erases
 * the weak eye's spatial guide at the crossings.
 */

import { describe, it, expect } from 'vitest';
import { drawSynoptophoreTargets } from '../engine/synop-render';
import type { AppState } from '../types/clinical';

interface Stroke {
    readonly style: string;
    readonly width: number;
}

function recordingContext(): { ctx: CanvasRenderingContext2D; strokes: Stroke[] } {
    const strokes: Stroke[] = [];
    const target: Record<string, unknown> = { strokeStyle: '', fillStyle: '', lineWidth: 1, lineCap: 'butt' };
    const ctx = new Proxy(target, {
        get(object, prop) {
            if (prop === 'stroke') {
                return () =>
                    strokes.push({ style: String(object.strokeStyle), width: Number(object.lineWidth) });
            }
            if (typeof prop === 'symbol') return undefined;
            if (prop in object) return object[prop];
            return () => {};
        },
        set(object, prop, value) {
            if (typeof prop !== 'symbol') object[prop as string] = value;
            return true;
        },
    }) as unknown as CanvasRenderingContext2D;
    return { ctx, strokes };
}

function synopState(overrides: Partial<AppState> = {}): AppState {
    return {
        synopCalibratorLeftR: 255,
        synopCalibratorRightG: 255,
        synopCalibratorRightB: 255,
        lazyEyeSide: 'left',
        redEyeSide: 'left',
        synopStrongEyeContrastFactor: 0.3,
        synopShowLazyGrid: true,
        synopShowStrongGrid: true,
        synopTargetX: 24,
        synopTargetY: 0,
        synopTargetSize: 65,
        synopTargetType: 'ring-dot',
        ...overrides,
    } as AppState;
}

describe('synoptophore target rendering', () => {
    it('draws the strong eye grid first and the weak eye grid on top', () => {
        const { ctx, strokes } = recordingContext();

        drawSynoptophoreTargets({ width: 256 } as HTMLCanvasElement, ctx, synopState());

        // The grid block issues exactly two strokes before the target geometry:
        // the strong eye's attenuated channels first, then the lazy eye's colour.
        expect(strokes.slice(0, 2)).toEqual([
            { style: 'rgb(127, 165, 165)', width: 2.5 },
            { style: 'rgb(255, 127, 127)', width: 2.5 },
        ]);
    });

    it('keeps the weak eye grid above the strong eye grid when the lazy eye is cyan', () => {
        const { ctx, strokes } = recordingContext();

        drawSynoptophoreTargets(
            { width: 256 } as HTMLCanvasElement,
            ctx,
            synopState({ lazyEyeSide: 'right' })
        );

        expect(strokes.slice(0, 2)).toEqual([
            { style: 'rgb(165, 127, 127)', width: 2.5 },
            { style: 'rgb(127, 255, 255)', width: 2.5 },
        ]);
    });
});
