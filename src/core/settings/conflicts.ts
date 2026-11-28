/**
 * @file conflicts.ts
 * @description Directional mutual exclusivity of the legacy settings store.
 * `main:src/store.ts:361-390` let the *last touched* control win, so switching
 * Static off switches Flicker off with it, while switching Flicker on pins Static.
 * `normalizeSettings` cannot express that direction, because it only knows the
 * invariant and no history. This file is a verbatim port of the legacy resolver.
 *
 * Carve-out from "the core is frozen" per design decision 11: derived setting
 * flags only, no thresholds, timings or staircase values.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU GPL v3
 */

import type { SettingsV2 } from './schema';

/** The control the user just touched, in `SettingsV2` field terms. */
export type SettingTrigger =
    | 'peripheral'
    | 'crowding'
    | 'static'
    | 'flicker'
    | 'rdsRandomizeVertical'
    | 'rdsIsFloating'
    | null;

/**
 * Resolves the three mutually exclusive pairs the way `main` did:
 * - Crowding (flankers) and peripheral capture never run together; the control
 *   that was switched on wins, otherwise crowding is the one that yields.
 * - 10 Hz flicker requires a permanent patch, so it pins Static; switching Static
 *   off therefore switches Flicker off too.
 * - RDS vertical randomization and floating pursuit are exclusive the same way.
 */
export function resolveConflicts(settings: SettingsV2, trigger: SettingTrigger): SettingsV2 {
    const gabor = settings.gabor;
    const rds = settings.rds;

    let peripheral = gabor.peripheral;
    let crowding = gabor.crowding.enabled;
    let staticMode = gabor.static;
    let flicker = gabor.flicker;
    let randomizeVertical = rds.randomizeVertical;
    let floating = rds.floating;

    if (trigger === 'peripheral') {
        if (peripheral) crowding = false;
    } else if (trigger === 'crowding') {
        if (crowding) peripheral = false;
    } else if (peripheral && crowding) {
        crowding = false;
    }

    if (trigger === 'static' && !staticMode) {
        flicker = false;
    } else if (trigger === 'flicker' && flicker) {
        staticMode = true;
    } else if (!trigger && flicker) {
        staticMode = true;
    }

    if (trigger === 'rdsRandomizeVertical') {
        if (randomizeVertical) floating = false;
    } else if (trigger === 'rdsIsFloating') {
        if (floating) randomizeVertical = false;
    } else if (randomizeVertical && floating) {
        floating = false;
    }

    return {
        ...settings,
        gabor: {
            ...gabor,
            peripheral,
            static: staticMode,
            flicker,
            crowding: {
                ...gabor.crowding,
                enabled: crowding,
                orthogonal: crowding ? gabor.crowding.orthogonal : false,
                dynamic: crowding ? gabor.crowding.dynamic : false,
            },
        },
        rds: { ...rds, randomizeVertical, floating },
    };
}
