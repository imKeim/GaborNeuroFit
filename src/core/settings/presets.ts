/**
 * @file presets.ts
 * @description Clinical preset templates. The table mirrors the pre-refactor
 * `applyPresetTemplate` exactly; changing it changes therapy, not layout.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU GPL v3
 */

import type { GaborPreset } from '../types/clinical';
import { normalizeSettings } from './normalize';
import type { SettingsV2 } from './schema';

interface PresetPatch {
    readonly hardware: { readonly anaglyph: boolean };
    readonly gabor: {
        readonly stageAdvance: boolean;
        readonly flashDuration: 'adaptive' | '100' | '200' | '350';
        readonly peripheral: boolean;
        readonly crowding: { readonly enabled: boolean };
        readonly static: boolean;
        readonly flicker: boolean;
        readonly fusionLock: boolean;
        readonly dynamicLevelDrift: boolean;
        readonly densityVariance: boolean;
        readonly shapeVariance: boolean;
    };
}

const TEMPLATES: Record<Exclude<GaborPreset, 'custom'>, PresetPatch> = {
    occlusion: {
        hardware: { anaglyph: false },
        gabor: {
            stageAdvance: true,
            flashDuration: 'adaptive',
            peripheral: false,
            crowding: { enabled: false },
            static: false,
            flicker: false,
            fusionLock: false,
            dynamicLevelDrift: false,
            densityVariance: false,
            shapeVariance: false,
        },
    },
    binocular: {
        hardware: { anaglyph: true },
        gabor: {
            stageAdvance: true,
            flashDuration: 'adaptive',
            peripheral: false,
            crowding: { enabled: true },
            static: false,
            flicker: false,
            fusionLock: true,
            dynamicLevelDrift: false,
            densityVariance: false,
            shapeVariance: false,
        },
    },
    peripheral: {
        hardware: { anaglyph: true },
        gabor: {
            stageAdvance: true,
            flashDuration: '200',
            peripheral: true,
            crowding: { enabled: false },
            static: false,
            flicker: false,
            fusionLock: true,
            dynamicLevelDrift: false,
            densityVariance: false,
            shapeVariance: false,
        },
    },
    blitz: {
        hardware: { anaglyph: false },
        gabor: {
            stageAdvance: true,
            flashDuration: '100',
            peripheral: false,
            crowding: { enabled: false },
            static: false,
            flicker: false,
            fusionLock: false,
            dynamicLevelDrift: true,
            densityVariance: true,
            shapeVariance: true,
        },
    },
    flicker: {
        hardware: { anaglyph: true },
        gabor: {
            stageAdvance: true,
            flashDuration: 'adaptive',
            peripheral: false,
            crowding: { enabled: true },
            static: true,
            flicker: true,
            fusionLock: true,
            dynamicLevelDrift: false,
            densityVariance: false,
            shapeVariance: false,
        },
    },
};

/** Applies a preset template to the settings tree, resolving conflicts. */
export function applyPreset(settings: SettingsV2, preset: GaborPreset): SettingsV2 {
    if (preset === 'custom') {
        return normalizeSettings({ ...settings, gabor: { ...settings.gabor, preset } });
    }

    const template = TEMPLATES[preset];
    if (!template) return settings;

    return normalizeSettings({
        ...settings,
        hardware: { ...settings.hardware, ...template.hardware },
        gabor: {
            ...settings.gabor,
            ...template.gabor,
            preset,
            crowding: {
                ...settings.gabor.crowding,
                ...template.gabor.crowding,
                flankerDistance: 2,
                orthogonal: false,
                dynamic: false,
            },
        },
    });
}
