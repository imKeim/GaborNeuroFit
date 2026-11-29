/**
 * @file settings-rules.test.ts
 * @description Mutually exclusive settings and clinical preset templates.
 */

import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS, type SettingsV2 } from '../core/settings/schema';
import { normalizeSettings } from '../core/settings/normalize';
import { applyPreset } from '../core/settings/presets';

const clone = (): SettingsV2 => structuredClone(DEFAULT_SETTINGS);
const withGabor = (patch: Partial<SettingsV2['gabor']>): SettingsV2 => ({ ...clone(), gabor: { ...clone().gabor, ...patch } });

describe('settings normalization', () => {
    it('lets peripheral exclusion win over crowding and clears its sub-options', () => {
        const settings = withGabor({
            peripheral: true,
            crowding: { enabled: true, mode: 'all', flankerDistance: 4, orthogonal: true, dynamic: true },
        });
        const result = normalizeSettings(settings);

        expect(result.gabor.crowding).toMatchObject({ enabled: false, orthogonal: false, dynamic: false });
    });

    it('forces a static stimulus when flicker is enabled', () => {
        expect(normalizeSettings(withGabor({ flicker: true, static: false })).gabor.static).toBe(true);
    });

    it('keeps both modes off when they are switched off', () => {
        const result = normalizeSettings(withGabor({ flicker: false, static: false })).gabor;
        expect([result.static, result.flicker]).toEqual([false, false]);
    });

    it('keeps only one Synoptophore axis lock', () => {
        const settings = clone();
        settings.synop.lockVertical = true;
        settings.synop.lockHorizontal = true;
        const result = normalizeSettings(settings);
        expect([result.synop.lockVertical, result.synop.lockHorizontal]).toEqual([false, true]);
    });

    it('removes floating pursuit when vertical randomization is on', () => {
        const settings = clone();
        settings.rds.randomizeVertical = true;
        settings.rds.floating = true;
        expect(normalizeSettings(settings).rds.floating).toBe(false);
    });
});

describe('preset templates', () => {
    it('occlusion disables 3D, crowding and fusion lock', () => {
        const result = applyPreset(clone(), 'occlusion');
        expect(result.hardware.anaglyph).toBe(false);
        expect(result.gabor).toMatchObject({
            preset: 'occlusion',
            flashDuration: 'adaptive',
            peripheral: false,
            static: false,
            flicker: false,
            fusionLock: false,
        });
        expect(result.gabor.crowding.enabled).toBe(false);
    });

    it('flicker enables crowding, static, flicker, anaglyph and fusion lock', () => {
        const result = applyPreset(clone(), 'flicker');
        expect(result.hardware.anaglyph).toBe(true);
        expect(result.gabor).toMatchObject({
            preset: 'flicker',
            static: true,
            flicker: true,
            fusionLock: true,
            flashDuration: 'adaptive',
        });
        expect(result.gabor.crowding.enabled).toBe(true);
    });

    it('peripheral uses 200 ms exposure and eccentric placement', () => {
        const result = applyPreset(clone(), 'peripheral');
        expect(result.gabor).toMatchObject({ flashDuration: '200', peripheral: true, fusionLock: true });
        expect(result.gabor.crowding.enabled).toBe(false);
    });

    it('blitz uses 100 ms and enables all variance modes', () => {
        const result = applyPreset(clone(), 'blitz');
        expect(result.gabor).toMatchObject({
            flashDuration: '100',
            dynamicLevelDrift: true,
            densityVariance: true,
            shapeVariance: true,
        });
    });

    it('custom changes nothing but the marker', () => {
        const result = applyPreset(clone(), 'custom');
        expect(result.gabor.preset).toBe('custom');
        expect(result.gabor.flashDuration).toBe(DEFAULT_SETTINGS.gabor.flashDuration);
    });

    it('never leaves crowding sub-options enabled by a template', () => {
        for (const preset of ['occlusion', 'binocular', 'peripheral', 'blitz', 'flicker'] as const) {
            const result = applyPreset(clone(), preset);
            if (!result.gabor.crowding.enabled) {
                expect(result.gabor.crowding.orthogonal).toBe(false);
                expect(result.gabor.crowding.dynamic).toBe(false);
            }
        }
    });
});
