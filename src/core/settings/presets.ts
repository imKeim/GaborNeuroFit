/**
 * @file presets.ts
 * @description Clinical preset templates. The table mirrors the pre-refactor
 * `applyPresetTemplate` exactly; changing it changes therapy, not layout.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { GaborPreset, AppMode } from '../types/clinical';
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

/**
 * Re-applies the template named by `settings.gabor.preset`. `main` does this on
 * load and every time Gabor becomes the active tab (`main:src/store.ts:493`,
 * `main:src/controller/settings.ts:224`), which keeps the preset card honest
 * without any click on it. `custom` is a user decision, so it passes through
 * untouched — and by reference, so callers can skip a pointless write.
 */
export function restorePreset(settings: SettingsV2): SettingsV2 {
    return settings.gabor.preset === 'custom' ? settings : applyPreset(settings, settings.gabor.preset);
}

/**
 * Template application at boot, mirroring `main:src/store.ts → loadSettings`: the
 * preset is restored only on the Gabor branch. A stereogram boot pins `anaglyph`
 * (entering RDS does the same, because 3D is not optional there), and the
 * synoptophore keeps the stored tree untouched. Applying the Gabor template in
 * either mode used to clear `anaglyph` in memory and in every saved session while
 * the interface showed a 3D module.
 */
export function restorePresetForMode(settings: SettingsV2, mode: AppMode): SettingsV2 {
    if (mode === 'rds') {
        return settings.hardware.anaglyph ? settings : { ...settings, hardware: { ...settings.hardware, anaglyph: true } };
    }
    if (mode === 'gabor') return restorePreset(settings);
    return settings;
}

/**
 * Port of `main:src/store.ts:576-584 → detectMatchingPreset`. Evaluates the live
 * flags against the template rules, so a manual edit moves the highlight to the
 * matching template or to `custom` instead of leaving it stale.
 *
 * The comparison is verbatim: `binocular`, `peripheral` and `flicker` also require
 * `crowding.flankerDistance === 2`; `occlusion` and `blitz` ignore it, exactly as
 * the legacy predicate did.
 */
export function detectPreset(settings: SettingsV2): GaborPreset {
    const gabor = settings.gabor;
    const anaglyph = settings.hardware.anaglyph;
    const crowding = gabor.crowding;

    if (
        gabor.stageAdvance === true &&
        gabor.flashDuration === 'adaptive' &&
        gabor.peripheral === false &&
        crowding.enabled === false &&
        crowding.orthogonal === false &&
        crowding.dynamic === false &&
        gabor.static === false &&
        anaglyph === false &&
        gabor.dynamicLevelDrift === false &&
        gabor.densityVariance === false &&
        gabor.shapeVariance === false &&
        gabor.flicker === false &&
        gabor.fusionLock === false
    ) {
        return 'occlusion';
    }

    if (
        crowding.flankerDistance === 2 &&
        gabor.stageAdvance === true &&
        gabor.flashDuration === 'adaptive' &&
        gabor.peripheral === false &&
        crowding.enabled === true &&
        crowding.orthogonal === false &&
        crowding.dynamic === false &&
        gabor.static === false &&
        anaglyph === true &&
        gabor.dynamicLevelDrift === false &&
        gabor.densityVariance === false &&
        gabor.shapeVariance === false &&
        gabor.flicker === false &&
        gabor.fusionLock === true
    ) {
        return 'binocular';
    }

    if (
        crowding.flankerDistance === 2 &&
        gabor.stageAdvance === true &&
        gabor.flashDuration === '200' &&
        gabor.peripheral === true &&
        crowding.enabled === false &&
        crowding.orthogonal === false &&
        crowding.dynamic === false &&
        gabor.static === false &&
        anaglyph === true &&
        gabor.dynamicLevelDrift === false &&
        gabor.densityVariance === false &&
        gabor.shapeVariance === false &&
        gabor.flicker === false &&
        gabor.fusionLock === true
    ) {
        return 'peripheral';
    }

    if (
        gabor.stageAdvance === true &&
        gabor.flashDuration === '100' &&
        gabor.peripheral === false &&
        crowding.enabled === false &&
        crowding.orthogonal === false &&
        crowding.dynamic === false &&
        gabor.static === false &&
        anaglyph === false &&
        gabor.dynamicLevelDrift === true &&
        gabor.densityVariance === true &&
        gabor.shapeVariance === true &&
        gabor.flicker === false &&
        gabor.fusionLock === false
    ) {
        return 'blitz';
    }

    if (
        crowding.flankerDistance === 2 &&
        gabor.stageAdvance === true &&
        gabor.flashDuration === 'adaptive' &&
        gabor.peripheral === false &&
        crowding.enabled === true &&
        crowding.orthogonal === false &&
        crowding.dynamic === false &&
        gabor.static === true &&
        anaglyph === true &&
        gabor.dynamicLevelDrift === false &&
        gabor.densityVariance === false &&
        gabor.shapeVariance === false &&
        gabor.flicker === true &&
        gabor.fusionLock === true
    ) {
        return 'flicker';
    }

    return 'custom';
}
