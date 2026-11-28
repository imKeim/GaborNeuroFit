/**
 * @file migrate.ts
 * @description One-way migration from the 55 legacy keys written by the pre-refactor
 * Store into the validated settings tree. Legacy keys are only read, never deleted,
 * so a rollback to the previous build keeps working.
 *
 * Default-on semantics are preserved: several flags were historically "on unless the
 * stored string is exactly false". Do not simplify them without an ADR.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU GPL v3
 */

import type { Language } from '../types/clinical';
import { parseSettings, type SettingsV2 } from './schema';

type Reader = (key: string) => string | null;

const integer = (raw: string | null, fallback: number): number => {
    const value = Number.parseInt(raw ?? '', 10);
    return Number.isFinite(value) ? value : fallback;
};

const decimal = (raw: string | null, fallback: number): number => {
    const value = Number.parseFloat(raw ?? '');
    return Number.isFinite(value) ? value : fallback;
};

/** Historically "enabled unless explicitly disabled". */
const enabledByDefault = (raw: string | null): boolean => raw !== 'false';

/** Historically "disabled unless explicitly enabled". */
const disabledByDefault = (raw: string | null): boolean => raw === 'true';

const side = (raw: string | null, fallback: 'left' | 'right'): 'left' | 'right' =>
    raw === 'right' || raw === 'left' ? raw : fallback;

const channel = (raw: string | null, fallback: number): number => {
    const value = Number.parseInt(raw ?? '', 10);
    return Number.isFinite(value) ? value : fallback;
};

/**
 * Builds a validated settings tree from legacy keys.
 *
 * @param read storage reader (legacy key -> raw string)
 * @param fallbackLang language to use when no language was stored
 */
export function migrateLegacy(read: Reader, fallbackLang: Language = 'en'): SettingsV2 {
    const storedLang = read('gabor_lang');

    const raw = {
        version: 2,
        system: {
            lang: storedLang === 'ru' || storedLang === 'en' ? storedLang : fallbackLang,
            muted: disabledByDefault(read('gabor_muted')),
            monoAudio: disabledByDefault(read('gabor_mono_audio')),
        },
        hardware: {
            anaglyph: enabledByDefault(read('gabor_anaglyph')),
            redEyeSide: side(read('gabor_red_side'), 'left'),
            lazyEyeSide: side(read('gabor_lazy_side'), 'left'),
            strongEyeContrastFactor: decimal(read('gabor_strong_factor'), 0.3),
            calibrators: {
                r: channel(read('gabor_calib_left_r'), 255),
                g: channel(read('gabor_calib_right_g'), 255),
                b: channel(read('gabor_calib_right_b'), 255),
            },
            synopCalibrators: {
                r: channel(read('gabor_synop_calib_left_r'), 255),
                g: channel(read('gabor_synop_calib_right_g'), 255),
                b: channel(read('gabor_synop_calib_right_b'), 255),
            },
        },
        gabor: {
            preset: read('gabor_preset_mode') ?? 'occlusion',
            startLevel: integer(read('gabor_start_level'), 1),
            sessionLimit: integer(read('gabor_limit'), 80),
            flashDuration: read('gabor_flash_mode') ?? 'adaptive',
            autoAdvance: enabledByDefault(read('gabor_autonext')),
            stageAdvance: enabledByDefault(read('gabor_stage_advance')),
            timerLimitMinutes: integer(read('gabor_timer_limit'), 0),
            permanentCross: disabledByDefault(read('gabor_permanent_cross')),
            lowContrast: disabledByDefault(read('gabor_low_contrast')),
            dynamicLevelDrift: disabledByDefault(read('gabor_dynamic_level_drift')),
            densityVariance: disabledByDefault(read('gabor_density_variance')),
            shapeVariance: disabledByDefault(read('gabor_shape_variance')),
            peripheral: disabledByDefault(read('gabor_peripheral')),
            static: disabledByDefault(read('gabor_static')),
            flicker: disabledByDefault(read('gabor_flicker')),
            fusionLock: enabledByDefault(read('gabor_fusion_lock')),
            crowding: {
                enabled: disabledByDefault(read('gabor_crowding')),
                mode: read('gabor_crowding_mode') ?? 'vertical',
                flankerDistance: decimal(read('gabor_flanker_distance_coeff'), 2) >= 4 ? 4 : 2,
                orthogonal: disabledByDefault(read('gabor_orthogonal')),
                dynamic: disabledByDefault(read('gabor_dynamic_flankers')),
            },
        },
        synop: {
            pullSpeed: integer(read('gabor_synop_pull_speed'), 2500),
            targetType: read('gabor_synop_target_type') ?? 'ring-dot',
            targetSize: integer(read('gabor_synop_target_size'), 65),
            lazyGrid: disabledByDefault(read('gabor_synop_lazy_grid')),
            strongGrid: disabledByDefault(read('gabor_synop_strong_grid')),
            flicker: disabledByDefault(read('gabor_synop_flicker_active')),
            lockVertical: disabledByDefault(read('gabor_synop_lock_y')),
            lockHorizontal: disabledByDefault(read('gabor_synop_lock_x')),
            strongEyeContrastFactor: decimal(read('gabor_synop_strong_factor'), 0.3),
        },
        rds: {
            startDisparity: integer(read('gabor_rds_start_disparity'), 8),
            dotSize: integer(read('gabor_rds_dot_size'), 4),
            density: decimal(read('gabor_rds_density'), 0.5),
            autoAdvance: enabledByDefault(read('gabor_rds_autonext')),
            dynamic: enabledByDefault(read('gabor_rds_dynamic')),
            randomizeVertical: disabledByDefault(read('gabor_rds_randomize_vertical')),
            floating: disabledByDefault(read('gabor_rds_floating')),
            floatSpeed: read('gabor_rds_float_speed') ?? 'medium',
            permanentCross: enabledByDefault(read('gabor_rds_permanent_cross')),
            sessionLimit: integer(read('gabor_rds_session_limit'), 30),
        },
    };

    return normalize(parseSettings(raw));
}

/**
 * Reproduces the mutual exclusions the old Store applied on load:
 * peripheral wins over crowding, crowding owns its sub-options, flicker needs a
 * static stimulus, and vertical randomization excludes floating pursuit.
 */
function normalize(settings: SettingsV2): SettingsV2 {
    const gabor = settings.gabor;
    const crowdingEnabled = gabor.peripheral ? false : gabor.crowding.enabled;
    const staticMode = gabor.flicker ? true : gabor.static;
    const rds = settings.rds;
    const floating = rds.randomizeVertical ? false : rds.floating;

    return {
        ...settings,
        gabor: {
            ...gabor,
            static: staticMode,
            crowding: {
                ...gabor.crowding,
                enabled: crowdingEnabled,
                orthogonal: crowdingEnabled ? gabor.crowding.orthogonal : false,
                dynamic: crowdingEnabled ? gabor.crowding.dynamic : false,
            },
        },
        rds: { ...rds, floating },
    };
}
