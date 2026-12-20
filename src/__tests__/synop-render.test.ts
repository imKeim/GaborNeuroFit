/**
 * @file synop-render.test.ts
 * @description Drawing order of the synoptophore targets: the weak eye's grid
 * is drawn on top of the strong eye's grid, is a touch thicker, and clears a
 * slightly wider/longer footprint of the strong grid first so the strong
 * channel's anti-aliased fringe and dash caps cannot tint the weak dashes.
 */

import { describe, it, expect } from 'vitest';
import { drawSynoptophoreTargets } from '../engine/synop-render';
import type { AppState } from '../types/clinical';

interface Stroke {
    readonly style: string;
    readonly width: number;
    readonly composite: string;
    readonly dash: number[];
}

function recordingContext(): { ctx: CanvasRenderingContext2D; strokes: Stroke[] } {
    const strokes: Stroke[] = [];
    const target: Record<string, unknown> = {
        strokeStyle: '',
        fillStyle: '',
        lineWidth: 1,
        lineCap: 'butt',
        globalCompositeOperation: 'source-over',
        __dash: [],
    };
    const ctx = new Proxy(target, {
        get(object, prop) {
            if (prop === 'stroke') {
                return () =>
                    strokes.push({
                        style: String(object.strokeStyle),
                        width: Number(object.lineWidth),
                        composite: String(object.globalCompositeOperation),
                        dash: [...(object.__dash as number[])],
                    });
            }
            if (prop === 'setLineDash') {
                return (dash: number[]) => {
                    object.__dash = [...dash];
                };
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
    it('cuts the strong grid out under a slightly thicker weak eye grid', () => {
        const { ctx, strokes } = recordingContext();

        drawSynoptophoreTargets({ width: 256 } as HTMLCanvasElement, ctx, synopState());

        expect(strokes.slice(0, 3)).toEqual([
            {
                style: 'rgb(127, 165, 165)',
                width: 2.5,
                composite: 'source-over',
                dash: [2, 5],
            },
            {
                style: '#000',
                width: 3.8,
                composite: 'destination-out',
                dash: [3.5, 3.5],
            },
            {
                style: 'rgb(255, 127, 127)',
                width: 2.8,
                composite: 'source-over',
                dash: [2, 5],
            },
        ]);
        // The eraser must leave the composite mode as it found it for the target.
        expect(strokes[3].composite).toBe('source-over');
    });

    it('keeps the weak eye grid above the strong eye grid when the lazy eye is cyan', () => {
        const { ctx, strokes } = recordingContext();

        drawSynoptophoreTargets(
            { width: 256 } as HTMLCanvasElement,
            ctx,
            synopState({ lazyEyeSide: 'right' })
        );

        expect(strokes.slice(0, 3).map((stroke) => [stroke.style, stroke.composite])).toEqual([
            ['rgb(165, 127, 127)', 'source-over'],
            ['#000', 'destination-out'],
            ['rgb(127, 255, 255)', 'source-over'],
        ]);
        expect(strokes[2].width).toBe(2.8);
    });

    it('draws the weak grid slightly thicker without a cutout when the strong grid is off', () => {
        const { ctx, strokes } = recordingContext();

        drawSynoptophoreTargets(
            { width: 256 } as HTMLCanvasElement,
            ctx,
            synopState({ synopShowStrongGrid: false })
        );

        expect(strokes[0]).toMatchObject({
            style: 'rgb(255, 127, 127)',
            width: 2.8,
            composite: 'source-over',
            dash: [2, 5],
        });
        expect(strokes.some((stroke) => stroke.composite === 'destination-out')).toBe(false);
    });

    it('leaves the strong grid untouched when the weak grid is off', () => {
        const { ctx, strokes } = recordingContext();

        drawSynoptophoreTargets(
            { width: 256 } as HTMLCanvasElement,
            ctx,
            synopState({ synopShowLazyGrid: false })
        );

        expect(strokes[0]).toMatchObject({
            style: 'rgb(127, 165, 165)',
            width: 2.5,
            composite: 'source-over',
            dash: [2, 5],
        });
        // Only the strong grid precedes the target geometry; the ring below has
        // its own thicker target stroke and is not a second grid.
        expect(strokes.slice(0, 2).filter((stroke) => stroke.width === 2.5)).toHaveLength(1);
        expect(strokes.some((stroke) => stroke.composite === 'destination-out')).toBe(false);
    });
});
