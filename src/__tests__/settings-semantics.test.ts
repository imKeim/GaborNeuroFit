/**
 * @file settings-semantics.test.ts
 * @description Behaviour restored from `main:src/store.ts` (design decision 11):
 * directional conflict resolution (`resolveConflicts`, legacy lines 361-390),
 * preset detection (`detectMatchingPreset`, legacy lines 576-584) and the template
 * re-application on load / Gabor entry (`applyPresetTemplate`, legacy line 493).
 *
 * The port is verbatim, so this file is the specification: one case per branch of
 * the resolver and one case per field of every detection template. No thresholds,
 * timings or staircase values are involved.
 */

import { describe, expect, it } from 'vitest';
import { resolveConflicts, type SettingTrigger } from '../core/settings/conflicts';
import { normalizeSettings } from '../core/settings/normalize';
import { applyPreset, detectPreset, restorePreset, restorePresetForMode } from '../core/settings/presets';
import { createDefaultSettings, type SettingsV2 } from '../core/settings/schema';
import type { AppMode } from '../core/types/clinical';

type TemplateName = 'occlusion' | 'binocular' | 'peripheral' | 'blitz' | 'flicker';

const fresh = (): SettingsV2 => createDefaultSettings();

/** Builds a tree, lets the test set the flags it cares about. */
function state(init: (settings: SettingsV2) => void): SettingsV2 {
    const settings = fresh();
    init(settings);
    return settings;
}

// ======================= detectPreset =======================

/**
 * Legacy fields flattened to `SettingsV2` names. `anaglyph` lives in `hardware`,
 * `flankerDistance` in `gabor.crowding`, everything else in `gabor`.
 */
interface Shape {
    stageAdvance: boolean;
    flashDuration: SettingsV2['gabor']['flashDuration'];
    peripheral: boolean;
    crowding: boolean;
    orthogonal: boolean;
    dynamic: boolean;
    static: boolean;
    anaglyph: boolean;
    dynamicLevelDrift: boolean;
    densityVariance: boolean;
    shapeVariance: boolean;
    flicker: boolean;
    fusionLock: boolean;
    flankerDistance: SettingsV2['gabor']['crowding']['flankerDistance'];
}

function build(shape: Shape): SettingsV2 {
    const settings = fresh();
    return {
        ...settings,
        hardware: { ...settings.hardware, anaglyph: shape.anaglyph },
        gabor: {
            ...settings.gabor,
            stageAdvance: shape.stageAdvance,
            flashDuration: shape.flashDuration,
            peripheral: shape.peripheral,
            static: shape.static,
            flicker: shape.flicker,
            fusionLock: shape.fusionLock,
            dynamicLevelDrift: shape.dynamicLevelDrift,
            densityVariance: shape.densityVariance,
            shapeVariance: shape.shapeVariance,
            crowding: {
                ...settings.gabor.crowding,
                enabled: shape.crowding,
                flankerDistance: shape.flankerDistance,
                orthogonal: shape.orthogonal,
                dynamic: shape.dynamic,
            },
        },
    };
}

/** `main:src/store.ts:594-599`, transcribed one template at a time. */
const OCCLUSION: Shape = {
    stageAdvance: true,
    flashDuration: 'adaptive',
    peripheral: false,
    crowding: false,
    orthogonal: false,
    dynamic: false,
    static: false,
    anaglyph: false,
    dynamicLevelDrift: false,
    densityVariance: false,
    shapeVariance: false,
    flicker: false,
    fusionLock: false,
    flankerDistance: 2,
};
const BINOCULAR: Shape = { ...OCCLUSION, crowding: true, anaglyph: true, fusionLock: true };
const PERIPHERAL: Shape = { ...BINOCULAR, flashDuration: '200', peripheral: true, crowding: false };
const BLITZ: Shape = {
    ...OCCLUSION,
    flashDuration: '100',
    dynamicLevelDrift: true,
    densityVariance: true,
    shapeVariance: true,
};
const FLICKER: Shape = { ...BINOCULAR, static: true, flicker: true };

const TEMPLATES: Record<TemplateName, Shape> = {
    occlusion: OCCLUSION,
    binocular: BINOCULAR,
    peripheral: PERIPHERAL,
    blitz: BLITZ,
    flicker: FLICKER,
};

/**
 * Fields each template actually checks, in legacy order. `flankerDistance` is
 * deliberately absent from `occlusion` and `blitz`: `main` does not test it there.
 */
const CONDITIONS: Record<TemplateName, readonly (keyof Shape)[]> = {
    occlusion: [
        'stageAdvance',
        'flashDuration',
        'peripheral',
        'crowding',
        'orthogonal',
        'dynamic',
        'static',
        'anaglyph',
        'dynamicLevelDrift',
        'densityVariance',
        'shapeVariance',
        'flicker',
        'fusionLock',
    ],
    binocular: [
        'flankerDistance',
        'stageAdvance',
        'flashDuration',
        'peripheral',
        'crowding',
        'orthogonal',
        'dynamic',
        'static',
        'anaglyph',
        'dynamicLevelDrift',
        'densityVariance',
        'shapeVariance',
        'flicker',
        'fusionLock',
    ],
    peripheral: [
        'flankerDistance',
        'stageAdvance',
        'flashDuration',
        'peripheral',
        'crowding',
        'orthogonal',
        'dynamic',
        'static',
        'anaglyph',
        'dynamicLevelDrift',
        'densityVariance',
        'shapeVariance',
        'flicker',
        'fusionLock',
    ],
    blitz: [
        'stageAdvance',
        'flashDuration',
        'peripheral',
        'crowding',
        'orthogonal',
        'dynamic',
        'static',
        'anaglyph',
        'dynamicLevelDrift',
        'densityVariance',
        'shapeVariance',
        'flicker',
        'fusionLock',
    ],
    flicker: [
        'flankerDistance',
        'stageAdvance',
        'flashDuration',
        'peripheral',
        'crowding',
        'orthogonal',
        'dynamic',
        'static',
        'anaglyph',
        'dynamicLevelDrift',
        'densityVariance',
        'shapeVariance',
        'flicker',
        'fusionLock',
    ],
};

/** One single-field deviation per detection field. */
const FLIPS: Record<keyof Shape, (shape: Shape) => void> = {
    stageAdvance: (shape) => {
        shape.stageAdvance = !shape.stageAdvance;
    },
    flashDuration: (shape) => {
        shape.flashDuration = '350';
    },
    peripheral: (shape) => {
        shape.peripheral = !shape.peripheral;
    },
    crowding: (shape) => {
        shape.crowding = !shape.crowding;
    },
    orthogonal: (shape) => {
        shape.orthogonal = true;
    },
    dynamic: (shape) => {
        shape.dynamic = true;
    },
    static: (shape) => {
        shape.static = !shape.static;
    },
    anaglyph: (shape) => {
        shape.anaglyph = !shape.anaglyph;
    },
    dynamicLevelDrift: (shape) => {
        shape.dynamicLevelDrift = !shape.dynamicLevelDrift;
    },
    densityVariance: (shape) => {
        shape.densityVariance = !shape.densityVariance;
    },
    shapeVariance: (shape) => {
        shape.shapeVariance = !shape.shapeVariance;
    },
    flicker: (shape) => {
        shape.flicker = !shape.flicker;
    },
    fusionLock: (shape) => {
        shape.fusionLock = !shape.fusionLock;
    },
    flankerDistance: (shape) => {
        shape.flankerDistance = 4;
    },
};

describe('detectPreset', () => {
    for (const name of Object.keys(TEMPLATES) as TemplateName[]) {
        it(`recognises the ${name} template`, () => {
            expect(detectPreset(build(TEMPLATES[name]))).toBe(name);
        });
    }

    it('falls back to custom when any single detection field deviates', () => {
        const misses: string[] = [];
        for (const name of Object.keys(TEMPLATES) as TemplateName[]) {
            for (const field of CONDITIONS[name]) {
                const shape: Shape = { ...TEMPLATES[name] };
                FLIPS[field](shape);
                if (detectPreset(build(shape)) !== 'custom') misses.push(`${name}.${field}`);
            }
        }
        expect(misses).toEqual([]);
    });

    it('breaks binocular, peripheral and flicker at flankerDistance 4', () => {
        for (const name of ['binocular', 'peripheral', 'flicker'] as const) {
            expect(detectPreset(build({ ...TEMPLATES[name], flankerDistance: 4 }))).toBe('custom');
        }
    });

    it('ignores flankerDistance for occlusion and blitz, exactly like main', () => {
        expect(detectPreset(build({ ...OCCLUSION, flankerDistance: 4 }))).toBe('occlusion');
        expect(detectPreset(build({ ...BLITZ, flankerDistance: 4 }))).toBe('blitz');
    });

    it('reports custom for the raw default tree, before any template is applied', () => {
        expect(detectPreset(fresh())).toBe('custom');
    });
});

// ======================= restorePreset =======================

/**
 * `main` re-applies the active template whenever settings load and whenever the
 * Gabor tab becomes active (`store.ts:493`, `controller/settings.ts:224`). The
 * shipped tree carries `preset='occlusion'` with the schema default
 * `anaglyph=true`, so without that re-application the very first manual edit
 * flips the card to `custom`.
 */
describe('restorePreset', () => {
    /**
     * `createDefaultSettings()` hands out the shared `DEFAULTS` sections for every
     * absent section (zod `.catch`), so these cases work on a deep clone: they must
     * neither mutate the defaults nor depend on a neighbour's edits.
     */
    const clone = (): SettingsV2 => structuredClone(createDefaultSettings());

    /** The shipped shape: `preset='occlusion'` with the schema's `anaglyph=true`. */
    const defaultLike = (): SettingsV2 => {
        const settings = clone();
        settings.gabor.preset = 'occlusion';
        settings.hardware.anaglyph = true;
        settings.gabor.fusionLock = true;
        return settings;
    };

    it('leaves a custom tree untouched, same reference and same flags', () => {
        const settings = defaultLike();
        settings.gabor.preset = 'custom';
        const snapshot = structuredClone(settings);
        const result = restorePreset(settings);

        expect(result).toBe(settings);
        expect(result).toEqual(snapshot);
    });

    it('applies the occlusion template to a default-like tree', () => {
        const settings = defaultLike();

        const result = restorePreset(settings);

        expect(result.hardware.anaglyph).toBe(false);
        expect(result.gabor.fusionLock).toBe(false);
        expect(result.gabor.preset).toBe('occlusion');
        expect(detectPreset(result)).toBe('occlusion');
    });

    it('applies whichever template the preset names, not a hard-coded one', () => {
        const settings = defaultLike();
        settings.gabor.preset = 'binocular';
        settings.hardware.anaglyph = false;
        settings.gabor.static = true;

        const result = restorePreset(settings);

        expect(result.hardware.anaglyph).toBe(true);
        expect(result.gabor.crowding.enabled).toBe(true);
        expect(result.gabor.fusionLock).toBe(true);
        expect(result.gabor.static).toBe(false);
        expect(detectPreset(result)).toBe('binocular');
    });

    it('is idempotent: restoring twice equals restoring once', () => {
        const once = restorePreset(defaultLike());
        const twice = restorePreset(once);

        expect(twice).toEqual(once);
        expect(twice).toEqual(applyPreset(defaultLike(), 'occlusion'));
    });

    it('keeps the fields the template does not own', () => {
        const settings = defaultLike();
        settings.gabor.sessionLimit = 40;
        settings.gabor.timerLimitMinutes = 5;
        settings.gabor.startLevel = 4;
        settings.synop.pullSpeed = 4000;
        settings.rds.dotSize = 6;

        const result = restorePreset(settings);

        expect(result.gabor.sessionLimit).toBe(40);
        expect(result.gabor.timerLimitMinutes).toBe(5);
        expect(result.gabor.startLevel).toBe(4);
        expect(result.synop.pullSpeed).toBe(4000);
        expect(result.rds.dotSize).toBe(6);
    });

    it('does not mutate its input', () => {
        const settings = defaultLike();
        const snapshot = structuredClone(settings);
        restorePreset(settings);

        expect(settings).toEqual(snapshot);
    });
});

// ======================= restorePresetForMode =======================

/**
 * `main:src/store.ts → loadSettings` applies the template only on the Gabor branch.
 * A stereogram boot pins `anaglyph` (RDS needs 3D) and the synoptophore keeps the
 * stored tree; restoring the occlusion template in either mode would silently turn
 * the 3D split off in memory and in every session saved afterwards.
 */
describe('restorePresetForMode: boot semantics of loadSettings', () => {
    const clone = (): SettingsV2 => structuredClone(createDefaultSettings());

    /** The occlusion card in storage, with the schema's `anaglyph=true` never restored. */
    const stored = (): SettingsV2 => {
        const settings = clone();
        settings.gabor.preset = 'occlusion';
        settings.hardware.anaglyph = true;
        settings.gabor.fusionLock = true;
        return settings;
    };

    it('applies the template when the app boots into Gabor', () => {
        const result = restorePresetForMode(stored(), 'gabor');

        expect(result.gabor.preset).toBe('occlusion');
        expect(result.hardware.anaglyph).toBe(false);
        expect(result.gabor.fusionLock).toBe(false);
        expect(detectPreset(result)).toBe('occlusion');
    });

    it('pins anaglyph and leaves the template untouched when booting into RDS', () => {
        const result = restorePresetForMode(stored(), 'rds');

        expect(result.hardware.anaglyph).toBe(true);
        // Not the Gabor branch: the card and its dependent flags stay as loaded.
        expect(result.gabor.preset).toBe('occlusion');
        expect(result.gabor.fusionLock).toBe(true);
    });

    it('pins anaglyph in RDS even when storage turned 3D off', () => {
        const settings = stored();
        settings.hardware.anaglyph = false;

        expect(restorePresetForMode(settings, 'rds').hardware.anaglyph).toBe(true);
    });

    it('leaves the synoptophore tree exactly as loaded', () => {
        const settings = stored();
        const result = restorePresetForMode(settings, 'synoptophore');

        expect(result).toBe(settings);
        expect(result.hardware.anaglyph).toBe(true);
        expect(result.gabor.preset).toBe('occlusion');
        expect(result.gabor.fusionLock).toBe(true);
    });

    it('keeps a custom Gabor tree untouched, like restorePreset', () => {
        const settings = stored();
        settings.gabor.preset = 'custom';

        expect(restorePresetForMode(settings, 'gabor')).toBe(settings);
    });

    it('covers every mode with the same input', () => {
        const modes: AppMode[] = ['gabor', 'rds', 'synoptophore'];
        for (const mode of modes) {
            const result = restorePresetForMode(stored(), mode);
            expect(result.gabor.preset).toBe('occlusion');
            expect(result.hardware.anaglyph).toBe(mode === 'gabor' ? false : true);
        }
    });
});

// ======================= resolveConflicts =======================

describe('resolveConflicts: peripheral and crowding', () => {
    it('lets peripheral win when peripheral is the trigger', () => {
        const settings = state((s) => {
            s.gabor.peripheral = true;
            s.gabor.crowding.enabled = true;
            s.gabor.crowding.orthogonal = true;
            s.gabor.crowding.dynamic = true;
        });
        const result = resolveConflicts(settings, 'peripheral');

        expect(result.gabor.peripheral).toBe(true);
        expect(result.gabor.crowding).toMatchObject({ enabled: false, orthogonal: false, dynamic: false });
    });

    it('lets crowding win when crowding is the trigger and keeps its sub-options', () => {
        const settings = state((s) => {
            s.gabor.peripheral = true;
            s.gabor.crowding.enabled = true;
            s.gabor.crowding.orthogonal = true;
            s.gabor.crowding.dynamic = true;
        });
        const result = resolveConflicts(settings, 'crowding');

        expect(result.gabor.peripheral).toBe(false);
        expect(result.gabor.crowding).toMatchObject({ enabled: true, orthogonal: true, dynamic: true });
    });

    it('leaves crowding alone when the peripheral trigger switched peripheral off', () => {
        const settings = state((s) => {
            s.gabor.peripheral = false;
            s.gabor.crowding.enabled = true;
            s.gabor.crowding.orthogonal = true;
        });
        const result = resolveConflicts(settings, 'peripheral');

        expect(result.gabor.crowding).toMatchObject({ enabled: true, orthogonal: true });
    });

    it('leaves peripheral alone when the crowding trigger switched crowding off', () => {
        const settings = state((s) => {
            s.gabor.peripheral = true;
            s.gabor.crowding.enabled = false;
            s.gabor.crowding.orthogonal = true;
            s.gabor.crowding.dynamic = true;
        });
        const result = resolveConflicts(settings, 'crowding');

        expect(result.gabor.peripheral).toBe(true);
        expect(result.gabor.crowding).toMatchObject({ enabled: false, orthogonal: false, dynamic: false });
    });

    it('clears crowding when both are on and no trigger says otherwise', () => {
        const settings = state((s) => {
            s.gabor.peripheral = true;
            s.gabor.crowding.enabled = true;
        });
        expect(resolveConflicts(settings, null).gabor.peripheral).toBe(true);
        expect(resolveConflicts(settings, null).gabor.crowding.enabled).toBe(false);
        expect(resolveConflicts(settings, 'static').gabor.crowding.enabled).toBe(false);
        expect(resolveConflicts(settings, 'rdsIsFloating').gabor.crowding.enabled).toBe(false);
    });

    it('always clears orthogonal and dynamic flankers when crowding is off', () => {
        const settings = state((s) => {
            s.gabor.crowding.enabled = false;
            s.gabor.crowding.orthogonal = true;
            s.gabor.crowding.dynamic = true;
        });
        const result = resolveConflicts(settings, 'flicker');
        expect(result.gabor.crowding).toMatchObject({ orthogonal: false, dynamic: false });
    });
});

describe('resolveConflicts: static and flicker', () => {
    it('turns flicker off together with static', () => {
        const settings = state((s) => {
            s.gabor.static = false;
            s.gabor.flicker = true;
        });
        const result = resolveConflicts(settings, 'static');

        expect(result.gabor.static).toBe(false);
        expect(result.gabor.flicker).toBe(false);
    });

    it('pins static when flicker is switched on', () => {
        const settings = state((s) => {
            s.gabor.static = false;
            s.gabor.flicker = true;
        });
        const result = resolveConflicts(settings, 'flicker');

        expect(result.gabor.static).toBe(true);
        expect(result.gabor.flicker).toBe(true);
    });

    it('does not pin static when the flicker trigger switched flicker off', () => {
        const settings = state((s) => {
            s.gabor.static = false;
            s.gabor.flicker = false;
        });
        expect(resolveConflicts(settings, 'flicker').gabor.static).toBe(false);
    });

    it('keeps flicker when static is switched on', () => {
        const settings = state((s) => {
            s.gabor.static = true;
            s.gabor.flicker = true;
        });
        expect(resolveConflicts(settings, 'static').gabor.flicker).toBe(true);
    });

    it('pins static under flicker when there is no trigger', () => {
        const settings = state((s) => {
            s.gabor.static = false;
            s.gabor.flicker = true;
        });
        const result = resolveConflicts(settings, null);

        expect(result.gabor.static).toBe(true);
        expect(result.gabor.flicker).toBe(true);
    });

    it('leaves both flags off when they are switched off', () => {
        const settings = state((s) => {
            s.gabor.static = false;
            s.gabor.flicker = false;
        });
        const result = resolveConflicts(settings, null);
        expect([result.gabor.static, result.gabor.flicker]).toEqual([false, false]);
    });
});

describe('resolveConflicts: RDS vertical randomization and floating pursuit', () => {
    it('clears floating when vertical randomization is the trigger', () => {
        const settings = state((s) => {
            s.rds.randomizeVertical = true;
            s.rds.floating = true;
        });
        const result = resolveConflicts(settings, 'rdsRandomizeVertical');

        expect(result.rds.randomizeVertical).toBe(true);
        expect(result.rds.floating).toBe(false);
    });

    it('clears vertical randomization when floating is the trigger', () => {
        const settings = state((s) => {
            s.rds.randomizeVertical = true;
            s.rds.floating = true;
        });
        const result = resolveConflicts(settings, 'rdsIsFloating');

        expect(result.rds.floating).toBe(true);
        expect(result.rds.randomizeVertical).toBe(false);
    });

    it('leaves floating alone when the floating trigger switched floating off', () => {
        const settings = state((s) => {
            s.rds.randomizeVertical = true;
            s.rds.floating = false;
        });
        const result = resolveConflicts(settings, 'rdsIsFloating');

        expect(result.rds.randomizeVertical).toBe(true);
        expect(result.rds.floating).toBe(false);
    });

    it('leaves vertical randomization alone when the vertical trigger switched it off', () => {
        const settings = state((s) => {
            s.rds.randomizeVertical = false;
            s.rds.floating = true;
        });
        const result = resolveConflicts(settings, 'rdsRandomizeVertical');

        expect(result.rds.randomizeVertical).toBe(false);
        expect(result.rds.floating).toBe(true);
    });

    it('clears floating when both are on and there is no trigger', () => {
        const settings = state((s) => {
            s.rds.randomizeVertical = true;
            s.rds.floating = true;
        });
        expect(resolveConflicts(settings, null).rds.floating).toBe(false);
        expect(resolveConflicts(settings, 'peripheral').rds.floating).toBe(false);
    });
});

describe('resolveConflicts: synoptophore axis locks', () => {
    const bothLocks = (): SettingsV2 =>
        state((s) => {
            s.synop.lockVertical = true;
            s.synop.lockHorizontal = true;
        });

    it('clears the horizontal lock when the vertical lock is the trigger', () => {
        const result = resolveConflicts(bothLocks(), 'synopLockY');

        expect(result.synop.lockVertical).toBe(true);
        expect(result.synop.lockHorizontal).toBe(false);
    });

    it('clears the vertical lock when the horizontal lock is the trigger', () => {
        const result = resolveConflicts(bothLocks(), 'synopLockX');

        expect(result.synop.lockHorizontal).toBe(true);
        expect(result.synop.lockVertical).toBe(false);
    });

    it('leaves the horizontal lock alone when the vertical trigger switched it off', () => {
        const settings = state((s) => {
            s.synop.lockVertical = false;
            s.synop.lockHorizontal = true;
        });
        const result = resolveConflicts(settings, 'synopLockY');

        expect(result.synop.lockVertical).toBe(false);
        expect(result.synop.lockHorizontal).toBe(true);
    });

    it('leaves the vertical lock alone when the horizontal trigger switched it off', () => {
        const settings = state((s) => {
            s.synop.lockVertical = true;
            s.synop.lockHorizontal = false;
        });
        const result = resolveConflicts(settings, 'synopLockX');

        expect(result.synop.lockVertical).toBe(true);
        expect(result.synop.lockHorizontal).toBe(false);
    });

    it('falls back to the normalize rule when there is no lock trigger', () => {
        expect(resolveConflicts(bothLocks(), null).synop).toMatchObject({ lockVertical: false, lockHorizontal: true });
        expect(resolveConflicts(bothLocks(), 'static').synop).toMatchObject({ lockVertical: false, lockHorizontal: true });
        expect(resolveConflicts(bothLocks(), 'synopLockX').synop).toEqual(normalizeSettings(bothLocks()).synop);
    });

    it('keeps the lock fallback identical to normalizeSettings for every trigger', () => {
        const fallback = normalizeSettings(bothLocks()).synop;
        for (const trigger of ['peripheral', 'rdsIsFloating', 'flicker'] as const) {
            expect(resolveConflicts(bothLocks(), trigger).synop).toEqual(fallback);
        }
    });

    it('leaves the other synoptophore fields untouched', () => {
        const settings = bothLocks();
        settings.synop.pullSpeed = 1500;
        settings.synop.lazyGrid = true;
        settings.synop.strongGrid = true;
        settings.synop.flicker = true;
        const result = resolveConflicts(settings, 'synopLockY');

        expect(result.synop).toMatchObject({ pullSpeed: 1500, lazyGrid: true, strongGrid: true, flicker: true });
    });
});

describe('resolveConflicts: purity', () => {
    const triggers: SettingTrigger[] = [
        null,
        'peripheral',
        'crowding',
        'static',
        'flicker',
        'rdsRandomizeVertical',
        'rdsIsFloating',
        'synopLockY',
        'synopLockX',
    ];

    it('never mutates its input and always returns a new tree', () => {
        for (const trigger of triggers) {
            const settings = state((s) => {
                s.gabor.peripheral = true;
                s.gabor.crowding.enabled = true;
                s.gabor.crowding.orthogonal = true;
                s.gabor.crowding.dynamic = true;
                s.gabor.static = false;
                s.gabor.flicker = true;
                s.rds.randomizeVertical = true;
                s.rds.floating = true;
            });
            const snapshot = structuredClone(settings);
            const result = resolveConflicts(settings, trigger);

            expect(settings).toEqual(snapshot);
            expect(result).not.toBe(settings);
            expect(result.gabor).not.toBe(settings.gabor);
            expect(result.gabor.crowding).not.toBe(settings.gabor.crowding);
            expect(result.rds).not.toBe(settings.rds);
            expect(result.synop).not.toBe(settings.synop);
        }
    });

    it('leaves fields outside the conflict pairs untouched', () => {
        const settings = state((s) => {
            s.gabor.startLevel = 4;
            s.gabor.flashDuration = '350';
            s.synop.flicker = true;
            s.synop.pullSpeed = 4000;
            s.rds.dotSize = 6;
            s.rds.density = 0.65;
        });
        const result = resolveConflicts(settings, 'static');

        expect(result.gabor.startLevel).toBe(4);
        expect(result.gabor.flashDuration).toBe('350');
        expect(result.synop.flicker).toBe(true);
        expect(result.synop.pullSpeed).toBe(4000);
        expect(result.rds.dotSize).toBe(6);
        expect(result.rds.density).toBe(0.65);
    });
});
