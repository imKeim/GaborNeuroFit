/**
 * @file progress-series.ts
 * @description Converts stored sessions into SVG chart geometry. Pure math, so the
 * dashboard component only draws what it is given.
 *
 * @clinical
 * Contrast sensitivity improves as the threshold drops, so the Gabor line must rise
 * when the patient improves: smaller contrast values are plotted lower on the chart
 * (higher SVG y). Stereopsis and vergence use the same convention.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { GaborSession, RdsSession, SessionCore, SynoptophoreSession } from '../types/sessions';

export type ChartKind = 'gabor' | 'synop' | 'rds';

export interface ChartPoint {
    readonly x: number;
    readonly y: number;
}

export interface ChartModel {
    readonly empty: boolean;
    readonly width: number;
    readonly height: number;
    readonly leftMargin: number;
    readonly rightMargin: number;
    readonly topMargin: number;
    readonly bottomMargin: number;
    readonly points: ChartPoint[];
    readonly topLabel: string;
    readonly bottomLabel: string;
}

const WIDTH = 320;
const HEIGHT = 120;
const LEFT = 32;
const RIGHT = 15;
const TOP = 15;
const BOTTOM = 15;
const PLOT_WIDTH = WIDTH - LEFT - RIGHT;
const PLOT_HEIGHT = HEIGHT - TOP - BOTTOM;
const SAMPLE_SIZE = 10;
const PIXELS_PER_PRISM_DIOPTER = 16;

const emptyChart = (): ChartModel => ({
    empty: true,
    width: WIDTH,
    height: HEIGHT,
    leftMargin: LEFT,
    rightMargin: RIGHT,
    topMargin: TOP,
    bottomMargin: BOTTOM,
    points: [],
    topLabel: '',
    bottomLabel: '',
});

/** Chronological last-10 window: storage keeps newest first. */
function sample<T>(sessions: readonly T[]): T[] {
    return sessions.slice(0, SAMPLE_SIZE).reverse();
}

function xAt(index: number, length: number): number {
    if (length <= 1) return LEFT;
    return LEFT + (index * PLOT_WIDTH) / (length - 1);
}

export function buildGaborChart(sessions: readonly GaborSession[]): ChartModel {
    if (sessions.length < 2) return emptyChart();

    const selected = sample(sessions);
    const contrasts = selected.map((session) => session.contrast);
    const max = Math.max(...contrasts);
    const min = Math.min(...contrasts);
    const spread = max - min;
    const padding = spread > 0 ? spread * 0.15 : 10;

    const topValue = Math.min(100, Math.round(max + padding));
    const bottomValue = Math.max(1, Math.round(min - padding));
    const range = topValue - bottomValue || 1;

    return {
        empty: false,
        width: WIDTH,
        height: HEIGHT,
        leftMargin: LEFT,
        rightMargin: RIGHT,
        topMargin: TOP,
        bottomMargin: BOTTOM,
        points: selected.map((session, index) => ({
            x: xAt(index, selected.length),
            y: TOP + ((session.contrast - bottomValue) / range) * PLOT_HEIGHT,
        })),
        topLabel: `${bottomValue}%`,
        bottomLabel: `${topValue}%`,
    };
}

export function buildRdsChart(sessions: readonly RdsSession[]): ChartModel {
    if (sessions.length < 2) return emptyChart();

    const selected = sample(sessions);
    return {
        empty: false,
        width: WIDTH,
        height: HEIGHT,
        leftMargin: LEFT,
        rightMargin: RIGHT,
        topMargin: TOP,
        bottomMargin: BOTTOM,
        points: selected.map((session, index) => ({
            x: xAt(index, selected.length),
            y: TOP + (((session.rdsDisparity ?? 4) - 1) / 7) * PLOT_HEIGHT,
        })),
        topLabel: '1px',
        bottomLabel: '8px',
    };
}

export function buildSynopChart(sessions: readonly SynoptophoreSession[]): ChartModel {
    if (sessions.length < 2) return emptyChart();

    const selected = sample(sessions);
    const deviations = selected.map(
        (session) => Math.sqrt((session.synopTargetX ?? 0) ** 2 + (session.synopTargetY ?? 0) ** 2) / PIXELS_PER_PRISM_DIOPTER
    );
    const max = Math.max(Math.max(...deviations), 5);

    return {
        empty: false,
        width: WIDTH,
        height: HEIGHT,
        leftMargin: LEFT,
        rightMargin: RIGHT,
        topMargin: TOP,
        bottomMargin: BOTTOM,
        points: deviations.map((deviation, index) => ({
            x: xAt(index, deviations.length),
            y: TOP + (deviation / max) * PLOT_HEIGHT,
        })),
        topLabel: '0.0Δ',
        bottomLabel: `${max.toFixed(1)}Δ`,
    };
}

/** Dispatches by protocol, tolerating mixed arrays from the repository. */
export function buildChart(kind: ChartKind, sessions: readonly SessionCore[]): ChartModel {
    if (kind === 'gabor') return buildGaborChart(sessions.filter((s) => s.protocol !== 'rds' && s.protocol !== 'synoptophore') as GaborSession[]);
    if (kind === 'rds') return buildRdsChart(sessions.filter((s) => s.protocol === 'rds') as RdsSession[]);
    return buildSynopChart(sessions.filter((s) => s.protocol === 'synoptophore') as SynoptophoreSession[]);
}

