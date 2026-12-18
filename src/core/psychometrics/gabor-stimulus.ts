/**
 * @file gabor-stimulus.ts
 * @description Generates the randomized parameters of one Gabor patch.
 *
 * @clinical
 * Orientation never approaches vertical: left/right tilt must stay unambiguous for
 * the patient. Higher stages raise spatial frequency and shrink the envelope, which
 * pushes V1 receptive fields toward their resolution limit. Below 12% contrast the
 * envelope grows (Ricco's area summation) so the stimulus remains detectable.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

export type RandomSource = () => number;

export interface GaborStimulusOptions {
    readonly level: number;
    readonly contrast: number;
    readonly dynamicLevelDrift: boolean;
    readonly densityVariance: boolean;
    readonly shapeVariance: boolean;
    readonly peripheral: boolean;
}

export interface GaborStimulus {
    readonly angleDeg: number;
    /** Spatial frequency in cycles per virtual pixel. */
    readonly frequency: number;
    /** Gaussian envelope sigma. */
    readonly sigma: number;
    readonly aspectRatio: number;
    readonly offsetX: number;
    readonly offsetY: number;
}

const FREQUENCY_BY_LEVEL: Record<number, { min: number; max: number }> = {
    1: { min: 0.03, max: 0.05 },
    2: { min: 0.05, max: 0.08 },
    3: { min: 0.08, max: 0.12 },
    4: { min: 0.12, max: 0.17 },
    5: { min: 0.17, max: 0.24 },
};

const SIGMA_BY_LEVEL: Record<number, { min: number; max: number }> = {
    1: { min: 40, max: 50 },
    2: { min: 32, max: 40 },
    3: { min: 24, max: 31 },
    4: { min: 18, max: 23 },
    5: { min: 12, max: 17 },
};

const clampLevel = (level: number): number => Math.max(1, Math.min(5, Math.round(level)));

const between = (random: RandomSource, min: number, max: number): number => random() * (max - min) + min;

export function createGaborStimulus(options: GaborStimulusOptions, random: RandomSource = Math.random): GaborStimulus {
    // Bounded rejection: an unlucky or constant random source must never freeze the app.
    let angleDeg = 0;
    for (let attempt = 0; attempt < 8; attempt++) {
        angleDeg = Math.floor(random() * 160) - 80;
        if (Math.abs(angleDeg) >= 15) break;
        angleDeg = random() < 0.5 ? -20 : 20;
    }
    if (Math.abs(angleDeg) < 15) angleDeg = 20;

    const driftedLevel = options.dynamicLevelDrift
        ? Math.max(1, Math.min(5, options.level + Math.floor(random() * 3) - 1))
        : options.level;
    const level = clampLevel(driftedLevel);

    const frequencyRange = FREQUENCY_BY_LEVEL[level] ?? FREQUENCY_BY_LEVEL[1];
    let minFrequency = frequencyRange.min;
    let maxFrequency = frequencyRange.max;

    if (options.densityVariance) {
        const span = frequencyRange.max - frequencyRange.min;
        minFrequency = Math.max(0.02, frequencyRange.min - span * 0.35);
        maxFrequency = Math.min(0.26, frequencyRange.max + span * 0.35);
    }

    const frequency = between(random, minFrequency, maxFrequency);

    const sigmaRange = SIGMA_BY_LEVEL[level] ?? SIGMA_BY_LEVEL[1];
    let sigma = between(random, sigmaRange.min, sigmaRange.max);

    if (options.contrast < 0.12) {
        sigma *= 1 + (0.12 - options.contrast) * 3;
    }

    const aspectRatio = options.shapeVariance ? between(random, 0.5, 2.0) : 1;

    let offsetX = 0;
    let offsetY = 0;
    if (options.peripheral) {
        const angle = random() * 2 * Math.PI;
        const distance = 55;
        offsetX = Math.cos(angle) * distance;
        offsetY = Math.sin(angle) * distance;
    }

    return { angleDeg, frequency, sigma, aspectRatio, offsetX, offsetY };
}

