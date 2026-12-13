/**
 * @file rds-dissolve.test.ts
 * @description Truth table for the post-answer melt mask. The animation must start
 * intact, erode from the outer edge inward, and finish as plain noise — on both
 * sides, since the mask has no left/right term.
 */

import { describe, it, expect } from 'vitest';
import { rdsDissolveOpacity } from '../engine/rds-render';

const radii = [0, 0.25, 0.5, 0.75, 1];

describe('RDS dissolve mask', () => {
    it('leaves the shape untouched before the melt', () => {
        for (const radius of radii) expect(rdsDissolveOpacity(radius, 0)).toBe(0);
    });

    it('ends as plain noise across the whole square', () => {
        for (const radius of radii) expect(rdsDissolveOpacity(radius, 1)).toBe(1);
    });

    it('erodes the outer edge before the centre', () => {
        const edge = rdsDissolveOpacity(1, 0.4);
        const middle = rdsDissolveOpacity(0.5, 0.4);
        const centre = rdsDissolveOpacity(0, 0.4);

        expect(edge).toBe(1);
        expect(edge).toBeGreaterThan(middle);
        expect(middle).toBeGreaterThan(centre);
        expect(centre).toBe(0);
    });

    it('never steps back while the melt runs', () => {
        let previous = 0;
        for (let progress = 0; progress <= 1.0001; progress += 0.1) {
            const value = rdsDissolveOpacity(1, progress);
            expect(value).toBeGreaterThanOrEqual(previous);
            previous = value;
        }
    });
});
