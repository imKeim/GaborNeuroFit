/**
 * @file gabor-stimulus.test.ts
 * @description Deterministic checks of stimulus randomization with a seeded source.
 */

import { describe, it, expect } from 'vitest';
import { createGaborStimulus } from '../core/psychometrics/gabor-stimulus';

const sequence = (...values: number[]): (() => number) => {
    let index = 0;
    return () => values[index++ % values.length];
};

const base = {
    level: 1,
    contrast: 0.5,
    dynamicLevelDrift: false,
    densityVariance: false,
    shapeVariance: false,
    peripheral: false,
};

describe('Gabor stimulus generation', () => {
    it('never produces an ambiguous near-vertical orientation, even with a constant source', () => {
        const stimulus = createGaborStimulus(base, () => 0.5);
        expect(Math.abs(stimulus.angleDeg)).toBeGreaterThanOrEqual(15);
    });

    it('keeps frequency inside the stage range', () => {
        const stimulus = createGaborStimulus({ ...base, level: 5 }, sequence(0.05, 0.5, 0.5, 0.5));
        expect(stimulus.frequency).toBeGreaterThanOrEqual(0.17);
        expect(stimulus.frequency).toBeLessThanOrEqual(0.24);
    });

    it('expands the envelope below the 12% contrast threshold (Ricco summation)', () => {
        const normal = createGaborStimulus({ ...base, contrast: 0.5 }, sequence(0.05, 0.5, 0.5, 0.5));
        const faint = createGaborStimulus({ ...base, contrast: 0.02 }, sequence(0.05, 0.5, 0.5, 0.5));
        expect(faint.sigma).toBeGreaterThan(normal.sigma);
    });

    it('applies elliptical shape variance only when enabled', () => {
        const round = createGaborStimulus(base, sequence(0.05, 0.5, 0.5, 0.9));
        const stretched = createGaborStimulus({ ...base, shapeVariance: true }, sequence(0.05, 0.5, 0.5, 0.9));
        expect(round.aspectRatio).toBe(1);
        expect(stretched.aspectRatio).not.toBe(1);
    });

    it('shifts the patch eccentrically in peripheral mode', () => {
        const stimulus = createGaborStimulus(
            { ...base, peripheral: true },
            sequence(0.05, 0.5, 0.5, 0.5, 0.5, 0.5)
        );
        expect(Math.hypot(stimulus.offsetX, stimulus.offsetY)).toBeCloseTo(55, 5);
    });
});
