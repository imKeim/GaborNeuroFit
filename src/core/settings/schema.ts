/**
 * @file schema.ts
 * @description Validated settings model. One object, one version, explicit bounds.
 * Every field has a safe fallback, so corrupted or hostile input can never reach
 * the render pipeline. Bounds are copied from the pre-refactor Store and must not
 * be "improved" without an ADR.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { z } from 'zod';

export const SETTINGS_VERSION = 2;

/** Numeric field: keeps finite numbers, clamps to the clinical range, otherwise falls back. */
const quantity = (fallback: number, min: number, max: number, rounding: 'none' | 'integer' = 'none') =>
    z.unknown().optional().transform((value): number => {
        if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
        const clamped = Math.min(max, Math.max(min, value));
        return rounding === 'integer' ? Math.round(clamped) : clamped;
    });

const flag = (fallback: boolean) => z.boolean().catch(fallback);

const choice = <T extends string>(values: readonly T[], fallback: T) =>
    z.enum(values as [T, ...T[]]).catch(fallback);

const densityValue = (fallback: 0.35 | 0.5 | 0.65) =>
    z.unknown().optional().transform((value): 0.35 | 0.5 | 0.65 =>
        value === 0.35 || value === 0.5 || value === 0.65 ? value : fallback
    );

const dotSizeValue = (fallback: 2 | 4 | 6) =>
    z.unknown().optional().transform((value): 2 | 4 | 6 => (value === 2 || value === 4 || value === 6 ? value : fallback));

const flankerDistanceValue = (fallback: 2 | 4) =>
    z.unknown().optional().transform((value): 2 | 4 => (value === 4 ? 4 : fallback));

/**
 * Pomodoro duration in minutes. The legacy `0` meant "off"; the shell now has a
 * dedicated toggle in the top bar, so an old zero maps to the default duration and
 * the timer still starts paused/off. One minute is kept for migration and tests.
 */
const timerLimitValue = (fallback: number) =>
    z.unknown().optional().transform((value): number => {
        if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
        const rounded = Math.round(value);
        if (rounded <= 0) return fallback;
        return Math.min(15, Math.max(1, rounded));
    });

const DEFAULTS = {
    version: 2 as const,
    system: {
        mode: 'gabor' as 'gabor' | 'rds' | 'synoptophore',
        lang: 'en' as 'en' | 'ru',
        muted: false,
        monoAudio: false,
    },
    hardware: {
        anaglyph: true,
        redEyeSide: 'left' as 'left' | 'right',
        lazyEyeSide: 'left' as 'left' | 'right',
        strongEyeContrastFactor: 0.3,
        calibrators: { r: 255, g: 255, b: 255 },
        synopCalibrators: { r: 255, g: 255, b: 255 },
    },
    gabor: {
        preset: 'occlusion' as 'occlusion' | 'blitz' | 'binocular' | 'flicker' | 'peripheral' | 'custom',
        startLevel: 1,
        sessionLimit: 80,
        flashDuration: 'adaptive' as 'adaptive' | '100' | '200' | '350',
        autoAdvance: true,
        stageAdvance: true,
        timerLimitMinutes: 10,
        permanentCross: false,
        lowContrast: false,
        dynamicLevelDrift: false,
        densityVariance: false,
        shapeVariance: false,
        peripheral: false,
        static: false,
        flicker: false,
        fusionLock: true,
        crowding: {
            enabled: false,
            mode: 'vertical' as 'vertical' | 'horizontal' | 'all',
            flankerDistance: 2 as 2 | 4,
            orthogonal: false,
            dynamic: false,
        },
    },
    synop: {
        pullSpeed: 2500,
        targetType: 'ring-dot' as 'ring-dot' | 'cross-square',
        targetSize: 65,
        lazyGrid: false,
        strongGrid: false,
        flicker: false,
        lockVertical: false,
        lockHorizontal: false,
        strongEyeContrastFactor: 0.3,
    },
    rds: {
        startDisparity: 8,
        dotSize: 4 as 2 | 4 | 6,
        density: 0.5 as 0.35 | 0.5 | 0.65,
        autoAdvance: true,
        dynamic: true,
        randomizeVertical: false,
        floating: false,
        floatSpeed: 'medium' as 'slow' | 'medium' | 'fast',
        permanentCross: true,
        sessionLimit: 30,
    },
} as const;

const systemSchema = z
    .object({
        mode: choice(['gabor', 'rds', 'synoptophore'] as const, DEFAULTS.system.mode),
        lang: choice(['en', 'ru'] as const, DEFAULTS.system.lang),
        muted: flag(DEFAULTS.system.muted),
        monoAudio: flag(DEFAULTS.system.monoAudio),
    })
    .catch(DEFAULTS.system);

const calibratorsSchema = z
    .object({
        r: quantity(DEFAULTS.hardware.calibrators.r, 0, 255, 'integer'),
        g: quantity(DEFAULTS.hardware.calibrators.g, 0, 255, 'integer'),
        b: quantity(DEFAULTS.hardware.calibrators.b, 0, 255, 'integer'),
    })
    .catch(DEFAULTS.hardware.calibrators);

const hardwareSchema = z
    .object({
        anaglyph: flag(DEFAULTS.hardware.anaglyph),
        redEyeSide: choice(['left', 'right'] as const, DEFAULTS.hardware.redEyeSide),
        lazyEyeSide: choice(['left', 'right'] as const, DEFAULTS.hardware.lazyEyeSide),
        strongEyeContrastFactor: quantity(DEFAULTS.hardware.strongEyeContrastFactor, 0.1, 1.0),
        calibrators: calibratorsSchema,
        synopCalibrators: calibratorsSchema,
    })
    .catch(DEFAULTS.hardware);

const crowdingSchema = z
    .object({
        enabled: flag(DEFAULTS.gabor.crowding.enabled),
        mode: choice(['vertical', 'horizontal', 'all'] as const, DEFAULTS.gabor.crowding.mode),
        flankerDistance: flankerDistanceValue(DEFAULTS.gabor.crowding.flankerDistance),
        orthogonal: flag(DEFAULTS.gabor.crowding.orthogonal),
        dynamic: flag(DEFAULTS.gabor.crowding.dynamic),
    })
    .catch(DEFAULTS.gabor.crowding);

const gaborSchema = z
    .object({
        preset: choice(
            ['occlusion', 'blitz', 'binocular', 'flicker', 'peripheral', 'custom'] as const,
            DEFAULTS.gabor.preset
        ),
        startLevel: quantity(DEFAULTS.gabor.startLevel, 1, 5, 'integer'),
        sessionLimit: quantity(DEFAULTS.gabor.sessionLimit, 0, 120, 'integer'),
        flashDuration: choice(['adaptive', '100', '200', '350'] as const, DEFAULTS.gabor.flashDuration),
        autoAdvance: flag(DEFAULTS.gabor.autoAdvance),
        stageAdvance: flag(DEFAULTS.gabor.stageAdvance),
        timerLimitMinutes: timerLimitValue(DEFAULTS.gabor.timerLimitMinutes),
        permanentCross: flag(DEFAULTS.gabor.permanentCross),
        lowContrast: flag(DEFAULTS.gabor.lowContrast),
        dynamicLevelDrift: flag(DEFAULTS.gabor.dynamicLevelDrift),
        densityVariance: flag(DEFAULTS.gabor.densityVariance),
        shapeVariance: flag(DEFAULTS.gabor.shapeVariance),
        peripheral: flag(DEFAULTS.gabor.peripheral),
        static: flag(DEFAULTS.gabor.static),
        flicker: flag(DEFAULTS.gabor.flicker),
        fusionLock: flag(DEFAULTS.gabor.fusionLock),
        crowding: crowdingSchema,
    })
    .catch(DEFAULTS.gabor);

const synopSchema = z
    .object({
        pullSpeed: quantity(DEFAULTS.synop.pullSpeed, 1000, 5000, 'integer'),
        targetType: choice(['ring-dot', 'cross-square'] as const, DEFAULTS.synop.targetType),
        targetSize: quantity(DEFAULTS.synop.targetSize, 30, 65, 'integer'),
        lazyGrid: flag(DEFAULTS.synop.lazyGrid),
        strongGrid: flag(DEFAULTS.synop.strongGrid),
        flicker: flag(DEFAULTS.synop.flicker),
        lockVertical: flag(DEFAULTS.synop.lockVertical),
        lockHorizontal: flag(DEFAULTS.synop.lockHorizontal),
        strongEyeContrastFactor: quantity(DEFAULTS.synop.strongEyeContrastFactor, 0.1, 1.0),
    })
    .catch(DEFAULTS.synop);

const rdsSchema = z
    .object({
        startDisparity: quantity(DEFAULTS.rds.startDisparity, 1, 8, 'integer'),
        dotSize: dotSizeValue(DEFAULTS.rds.dotSize),
        density: densityValue(DEFAULTS.rds.density),
        autoAdvance: flag(DEFAULTS.rds.autoAdvance),
        dynamic: flag(DEFAULTS.rds.dynamic),
        randomizeVertical: flag(DEFAULTS.rds.randomizeVertical),
        floating: flag(DEFAULTS.rds.floating),
        floatSpeed: choice(['slow', 'medium', 'fast'] as const, DEFAULTS.rds.floatSpeed),
        permanentCross: flag(DEFAULTS.rds.permanentCross),
        sessionLimit: quantity(DEFAULTS.rds.sessionLimit, 0, 45, 'integer'),
    })
    .catch(DEFAULTS.rds);

export const settingsSchema = z
    .object({
        version: z.literal(SETTINGS_VERSION).catch(SETTINGS_VERSION),
        system: systemSchema,
        hardware: hardwareSchema,
        gabor: gaborSchema,
        synop: synopSchema,
        rds: rdsSchema,
    })
    .catch(DEFAULTS);

/** Validated settings tree. Inferred from the schema so the two cannot drift. */
export type SettingsV2 = z.infer<typeof settingsSchema>;

/** Factory keeps callers from sharing a mutable literal. */
export function createDefaultSettings(): SettingsV2 {
    return settingsSchema.parse({});
}

export const DEFAULT_SETTINGS: SettingsV2 = createDefaultSettings();

/**
 * Parses arbitrary input into a valid settings tree. Never throws and never returns
 * partial data: invalid sections fall back to clinical defaults.
 */
export function parseSettings(raw: unknown): SettingsV2 {
    const result = settingsSchema.safeParse(raw);
    return result.success ? result.data : createDefaultSettings();
}


