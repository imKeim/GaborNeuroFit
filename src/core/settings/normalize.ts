/**
 * @file normalize.ts
 * @description Resolves mutually exclusive clinical settings. Kept in the core so the
 * modal, presets, migration and tests all agree on one rule set.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { SettingsV2 } from './schema';

export function normalizeSettings(settings: SettingsV2): SettingsV2 {
    const gabor = settings.gabor;

    const crowdingEnabled = gabor.peripheral ? false : gabor.crowding.enabled;
    const staticMode = gabor.flicker ? true : gabor.static;
    const flicker = staticMode ? gabor.flicker : false;

    const bothLocks = settings.synop.lockVertical && settings.synop.lockHorizontal;
    const rdsFloating = settings.rds.randomizeVertical ? false : settings.rds.floating;

    return {
        ...settings,
        hardware: settings.hardware,
        gabor: {
            ...gabor,
            static: staticMode,
            flicker,
            crowding: {
                ...gabor.crowding,
                enabled: crowdingEnabled,
                orthogonal: crowdingEnabled ? gabor.crowding.orthogonal : false,
                dynamic: crowdingEnabled ? gabor.crowding.dynamic : false,
            },
        },
        synop: {
            ...settings.synop,
            lockVertical: bothLocks ? false : settings.synop.lockVertical,
            lockHorizontal: settings.synop.lockHorizontal,
        },
        rds: { ...settings.rds, floating: rdsFloating },
    };
}
