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
 * @license GNU AGPL v3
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
    | 'synopLockY'
    | 'synopLockX'
    | null;

/**
 * Resolves the four mutually exclusive pairs the way `main` did:
 * - Crowding (flankers) and peripheral capture never run together; the control
 *   that was switched on wins, otherwise crowding is the one that yields.
 * - 10 Hz flicker requires a permanent patch, so it pins Static; switching Static
 *   off therefore switches Flicker off too.
 * - RDS vertical randomization and floating pursuit are exclusive the same way.
 * - Only one Synoptophore axis may be locked; the lock switched on last wins, so
 *   with the horizontal lock on, switching the vertical lock on releases the
 *   horizontal one instead of leaving the click dead. Without a lock trigger the
 *   `normalizeSettings` rule applies: the vertical lock yields.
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
    let lockVertical = settings.synop.lockVertical;
    let lockHorizontal = settings.synop.lockHorizontal;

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

    if (trigger === 'synopLockY') {
        if (lockVertical) lockHorizontal = false;
    } else if (trigger === 'synopLockX') {
        if (lockHorizontal) lockVertical = false;
    } else if (lockVertical && lockHorizontal) {
        lockVertical = false;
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
        synop: { ...settings.synop, lockVertical, lockHorizontal },
        rds: { ...rds, randomizeVertical, floating },
    };
}
