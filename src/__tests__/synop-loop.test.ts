/**
 * @file synop-loop.test.ts
 * @description The synoptophore flicker loop owns one monotonic phase: calling
 * `startSynopLoop` again or moving the target must not restart the clock or paint
 * a forced factor=1 frame over the running animation.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ref } from 'vue';
import { createArenaRenderer } from '../app/session/arena';
import { DEFAULT_SETTINGS, type SettingsV2 } from '../core/settings/schema';
import type { AppMode } from '../core/types/clinical';
import type { SynopPhase } from '../core/types/runtime';

function recordingContext(): { ctx: CanvasRenderingContext2D; strokes: string[] } {
    const strokes: string[] = [];
    const target: Record<string, unknown> = { strokeStyle: '', fillStyle: '', lineWidth: 1, lineCap: 'butt' };
    const ctx = new Proxy(target, {
        get(object, prop) {
            if (prop === 'stroke') return () => strokes.push(String(object.strokeStyle));
            if (prop === 'fill') return () => strokes.push(`fill:${String(object.fillStyle)}`);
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

function fakeCanvas(ctx?: CanvasRenderingContext2D): HTMLCanvasElement {
    return {
        width: 256,
        height: 256,
        getContext: (kind: string) => (kind === '2d' && ctx ? ctx : null),
        getBoundingClientRect: () => ({ width: 256, height: 256, top: 0, left: 0, right: 256, bottom: 256, x: 0, y: 0 }),
    } as unknown as HTMLCanvasElement;
}

describe('synoptophore flicker loop', () => {
    let now = 0;
    let frames: Map<number, FrameRequestCallback>;
    let nextFrame = 1;

    beforeEach(() => {
        now = 0;
        frames = new Map();
        nextFrame = 1;
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
            const id = nextFrame;
            nextFrame += 1;
            frames.set(id, callback);
            return id;
        });
        vi.stubGlobal('cancelAnimationFrame', (id: number) => {
            frames.delete(id);
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    function build(flicker: boolean, targetType: 'ring-dot' = 'ring-dot') {
        const overlay = recordingContext();
        const synopPhase = ref<SynopPhase>('aligning');
        const targetX = ref(8);
        const targetY = ref(0);
        const mode = ref<AppMode>('synoptophore');
        const paused = ref(false);
        const settings = ref<SettingsV2>({
            ...structuredClone(DEFAULT_SETTINGS),
            synop: {
                ...DEFAULT_SETTINGS.synop,
                flicker,
                lazyGrid: false,
                strongGrid: false,
                targetType,
                targetSize: 65,
                pullSpeed: 2500,
            },
        });
        const arena = createArenaRenderer({
            clock: {
                now: () => now,
                setTimeout: (callback) => globalThis.setTimeout(callback, 0) as unknown as number,
                clearTimeout: (id) => globalThis.clearTimeout(id),
            },
            settings,
            mode,
            paused,
            completed: ref(false),
            fusionTest: ref(false),
            phase: () => synopPhase.value,
            isStatic: () => false,
            gaborAnimated: () => false,
            gabor: {
                phase: ref('awaiting'),
                level: ref(1),
                contrast: ref(0.5),
                angleDeg: ref(0),
                frequency: ref(0.08),
                sigma: ref(30),
                aspectRatio: ref(1),
                offsetX: ref(0),
                offsetY: ref(0),
            },
            rds: {
                phase: ref('idle'),
                disparity: ref(4),
                targetSide: ref('left'),
                targetY: ref(0),
                driftX: ref(0),
                driftY: ref(0),
            },
            synop: { phase: synopPhase, targetX, targetY },
        });
        arena.attach({ gabor: fakeCanvas(), overlay: fakeCanvas(overlay.ctx), overlayCtx: overlay.ctx });
        overlay.strokes.length = 0;
        return {
            arena,
            strokes: {
                get length() {
                    return overlay.strokes.filter((style) => style.startsWith('rgb(')).length;
                },
                at(index: number) {
                    const painted = overlay.strokes.filter((style) => style.startsWith('rgb('));
                    return painted.at(index);
                },
            },
            targetX,
        };
    }

    function runNextFrame(): void {
        const [id, callback] = [...frames.entries()][0];
        frames.delete(id);
        callback(now);
    }

    it('keeps the phase monotonic across a repeated start and a target sync', () => {
        const { arena, strokes, targetX } = build(true);

        arena.startSynopLoop();
        now = 25;
        runNextFrame();
        expect(strokes.at(-1)).toBe('rgb(255, 127, 127)');

        // A repeated start and a coordinate update must not repaint synchronously or
        // reset the loop clock: at t = 50 ms the 10 Hz sine has returned to neutral.
        arena.startSynopLoop();
        const count = strokes.length;
        targetX.value = 20;
        arena.syncSynoptophore();
        expect(strokes.length).toBe(count);

        now = 50;
        runNextFrame();
        expect(strokes.at(-1)).toBe('rgb(127, 127, 127)');
    });

    it('paints a static frame on sync when flicker is off', () => {
        const { arena, strokes, targetX } = build(false);
        arena.startSynopLoop();
        expect(strokes.at(-1)).toBe('rgb(255, 127, 127)');
        const count = strokes.length;

        targetX.value = 24;
        arena.syncSynoptophore();
        expect(strokes.length).toBe(count + 1);
        expect(strokes.at(-1)).toBe('rgb(255, 127, 127)');
    });
});
