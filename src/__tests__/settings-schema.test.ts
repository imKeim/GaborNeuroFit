/**
 * @file settings-schema.test.ts
 * @description Contract tests for the validated settings tree: bounds, fallbacks and
 * the promise that hostile input never throws and never yields partial data.
 */

import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings, SETTINGS_VERSION } from '../core/settings/schema';

describe('settings schema', () => {
    it('clamps calibration channels to 0..255 and rounds them', () => {
        const settings = parseSettings({ hardware: { calibrators: { r: 300, g: -5, b: 12.6 } } });
        expect(settings.hardware.calibrators).toEqual({ r: 255, g: 0, b: 13 });
    });

    it('rejects an unknown preset and falls back to occlusion', () => {
        expect(parseSettings({ gabor: { preset: 'nope' } }).gabor.preset).toBe('occlusion');
    });

    it('keeps clinical bounds for level, balance, pull speed, target size and disparity', () => {
        const settings = parseSettings({
            gabor: { startLevel: 9 },
            hardware: { strongEyeContrastFactor: 2 },
            synop: { pullSpeed: 100, targetSize: 10 },
            rds: { startDisparity: 99 },
        });
        expect([
            settings.gabor.startLevel,
            settings.hardware.strongEyeContrastFactor,
            settings.synop.pullSpeed,
            settings.synop.targetSize,
            settings.rds.startDisparity,
        ]).toEqual([5, 1, 1000, 30, 8]);
    });

    it('never throws on hostile input', () => {
        expect(() => parseSettings(null)).not.toThrow();
        expect(() => parseSettings({ system: { lang: 42 } })).not.toThrow();
        expect(() => parseSettings({ hardware: null, gabor: 'x' })).not.toThrow();
    });

    it('falls back per section without losing the rest of the tree', () => {
        const settings = parseSettings({ hardware: null, system: { muted: true } });
        expect(settings.hardware).toEqual(DEFAULT_SETTINGS.hardware);
        expect(settings.system.muted).toBe(true);
        expect(settings.gabor).toEqual(DEFAULT_SETTINGS.gabor);
    });

    it('round-trips the defaults unchanged', () => {
        expect(parseSettings(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    });

    it('defaults the training mode to gabor and rejects unknown modes', () => {
        expect(parseSettings({}).system.mode).toBe('gabor');
        expect(parseSettings({ system: { mode: 'rds' } }).system.mode).toBe('rds');
        expect(parseSettings({ system: { mode: 'telepathy' } }).system.mode).toBe('gabor');
    });

    it('stamps version 2 even when the stored version is stale', () => {
        expect(parseSettings({ version: 1 }).version).toBe(SETTINGS_VERSION);
    });

    it('restricts density and dot size to their clinical sets', () => {
        const settings = parseSettings({ rds: { density: 0.42, dotSize: 5 } });
        expect([settings.rds.density, settings.rds.dotSize]).toEqual([0.5, 4]);
    });
});

