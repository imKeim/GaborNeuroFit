/**
 * @file progress-series.test.ts
 * @description Chart geometry pinned to the pre-refactor SVG math.
 */

import { describe, it, expect } from 'vitest';
import { buildChart, buildGaborChart, buildRdsChart, buildSynopChart } from '../core/dashboard/progress-series';
import type { GaborSession, RdsSession, SynoptophoreSession } from '../core/types/sessions';

const gabor = (contrast: number, timestamp: number): GaborSession => ({
    id: `g${timestamp}`,
    userId: 'u',
    timestamp,
    protocol: 'occlusion',
    score: 10,
    total: 12,
    level: 2,
    contrast,
    speed: 'adaptive',
    isAnaglyph: false,
    balance: 30,
    lazyEyeSide: 'left',
    isFlickerEnabled: false,
    isCrowdingEnabled: false,
    isPeripheralEnabled: false,
    isPermanentCrossEnabled: false,
    flankerDistanceCoeff: 2,
});

const rds = (disparity: number, timestamp: number): RdsSession => ({
    id: `r${timestamp}`,
    userId: 'u',
    timestamp,
    protocol: 'rds',
    score: 5,
    total: 8,
    level: 3,
    isAnaglyph: true,
    balance: 30,
    lazyEyeSide: 'left',
    rdsDotSize: 4,
    rdsDensity: 0.5,
    rdsDisparity: disparity,
});

const synop = (x: number, y: number, timestamp: number): SynoptophoreSession => ({
    id: `s${timestamp}`,
    userId: 'u',
    timestamp,
    protocol: 'synoptophore',
    synopTargetX: x,
    synopTargetY: y,
    synopStartDistance: 20,
    synopOutcome: 'slip',
    speed: 2500,
    isAnaglyph: true,
    balance: 30,
    lazyEyeSide: 'left',
    synopFlickerActive: false,
});

describe('progress charts', () => {
    it('returns an empty chart below two sessions', () => {
        const chart = buildGaborChart([gabor(40, 1)]);
        expect(chart.empty).toBe(true);
        expect(chart.points).toEqual([]);
    });

    it('orders gabor points chronologically and rises as contrast drops', () => {
        const chart = buildGaborChart([gabor(30, 200), gabor(60, 100)]);
        expect(chart.points).toHaveLength(2);
        expect(chart.points[0].x).toBeLessThan(chart.points[1].x);
        // Older session had higher contrast, so it sits lower on screen.
        expect(chart.points[0].y).toBeGreaterThan(chart.points[1].y);
        expect(chart.topLabel).toMatch(/%$/);
        expect(chart.bottomLabel).toMatch(/%$/);
    });

    it('maps the best stereopsis disparity to the top edge', () => {
        const chart = buildRdsChart([rds(1, 200), rds(8, 100)]);
        // Storage keeps newest first; the chart plots oldest -> newest.
        expect(chart.points[1].y).toBeCloseTo(chart.topMargin, 5);
        expect(chart.topLabel).toBe('1px');
    });

    it('converts synoptophore pixels into prism diopters', () => {
        const chart = buildSynopChart([synop(0, 0, 200), synop(16, 0, 100)]);
        // Oldest point: 1Δ with a 5Δ floor -> 1/5 of the plot height.
        expect(chart.points[0].y).toBeCloseTo(chart.topMargin + (chart.height - chart.topMargin - chart.bottomMargin) / 5, 5);
        expect(chart.points[1].y).toBeCloseTo(chart.topMargin, 5);
        expect(chart.bottomLabel).toBe('5.0Δ');
    });

    it('filters mixed repository arrays by protocol', () => {
        const sessions = [gabor(40, 100), gabor(30, 200), rds(4, 300), rds(2, 400), synop(10, 0, 500), synop(5, 0, 600)];
        expect(buildChart('gabor', sessions).points).toHaveLength(2);
        expect(buildChart('rds', sessions).points).toHaveLength(2);
        expect(buildChart('synop', sessions).points).toHaveLength(2);
    });
});
