/**
 * @file settings-migration.test.ts
 * @description Verifies that a patient upgrading from the previous build keeps the
 * eye setup, balance and clinical parameters, and that hostile or missing legacy
 * keys fall back safely.
 */

import { describe, it, expect } from 'vitest';
import { migrateLegacy } from '../core/settings/migrate';
import { SettingsRepository, SETTINGS_STORAGE_KEY } from '../core/settings/settings-repository';
import { createMemoryStorageAdapter, createLocalStorageAdapter } from '../adapters/storage.local.adapter';

const reader = (map: Record<string, string>) => (key: string) => map[key] ?? null;

describe('legacy settings migration', () => {
    it('restores eye sides, balance and start level from main keys', () => {
        const settings = migrateLegacy(
            reader({
                gabor_red_side: 'right',
                gabor_lazy_side: 'right',
                gabor_strong_factor: '0.25',
                gabor_start_level: '3',
                gabor_anaglyph: 'false',
                gabor_app_mode: 'rds',
                gabor_rds_start_disparity: '4',
            })
        );

        expect(settings.system.mode).toBe('rds');
        expect(settings.hardware).toMatchObject({
            redEyeSide: 'right',
            lazyEyeSide: 'right',
            strongEyeContrastFactor: 0.25,
            anaglyph: false,
        });
        expect(settings.gabor.startLevel).toBe(3);
        expect(settings.rds.startDisparity).toBe(4);
    });

    it('keeps historical default-on semantics', () => {
        const settings = migrateLegacy(reader({}));

        expect(settings.hardware.anaglyph).toBe(true);
        expect(settings.gabor.fusionLock).toBe(true);
        expect(settings.gabor.autoAdvance).toBe(true);
        expect(settings.rds.autoAdvance).toBe(true);
        expect(settings.rds.dynamic).toBe(true);
        expect(settings.rds.permanentCross).toBe(true);
        expect(settings.gabor.static).toBe(false);
        expect(settings.system.muted).toBe(false);
    });

    it('clears crowding sub-options when crowding is disabled but keeps the chosen spacing', () => {
        const settings = migrateLegacy(
            reader({
                gabor_crowding: 'false',
                gabor_flanker_distance_coeff: '4',
                gabor_orthogonal: 'true',
                gabor_dynamic_flankers: 'true',
            })
        );

        expect(settings.gabor.crowding).toEqual({
            enabled: false,
            mode: 'vertical',
            flankerDistance: 4,
            orthogonal: false,
            dynamic: false,
        });
    });

    it('lets peripheral win over crowding and flicker force a static stimulus', () => {
        const settings = migrateLegacy(
            reader({ gabor_peripheral: 'true', gabor_crowding: 'true', gabor_flicker: 'true' })
        );

        expect(settings.gabor.peripheral).toBe(true);
        expect(settings.gabor.crowding.enabled).toBe(false);
        expect(settings.gabor.static).toBe(true);
    });

    it('drops floating pursuit when vertical randomization is on', () => {
        const settings = migrateLegacy(reader({ gabor_rds_randomize_vertical: 'true', gabor_rds_floating: 'true' }));
        expect(settings.rds.floating).toBe(false);
    });

    it('survives corrupted numeric values and unknown enums', () => {
        const settings = migrateLegacy(
            reader({
                gabor_start_level: 'abc',
                gabor_synop_pull_speed: '',
                gabor_rds_dot_size: '5',
                gabor_preset_mode: 'nonsense',
                gabor_lang: 'de',
            })
        );

        expect(settings.gabor.startLevel).toBe(1);
        expect(settings.synop.pullSpeed).toBe(2500);
        expect(settings.rds.dotSize).toBe(4);
        expect(settings.gabor.preset).toBe('occlusion');
        expect(settings.system.lang).toBe('en');
    });

    it('honours an explicit language and an explicit false flag', () => {
        const settings = migrateLegacy(reader({ gabor_lang: 'ru', gabor_autonext: 'false' }), 'en');
        expect([settings.system.lang, settings.gabor.autoAdvance]).toEqual(['ru', false]);
    });
});

describe('settings repository', () => {
    it('migrates legacy data on first load and writes the v2 object', () => {
        const storage = createMemoryStorageAdapter({ gabor_start_level: '4', gabor_lazy_side: 'right' });
        const repository = new SettingsRepository(storage);

        const loaded = repository.load();

        expect(loaded.gabor.startLevel).toBe(4);
        expect(loaded.hardware.lazyEyeSide).toBe('right');
        expect(storage.get(SETTINGS_STORAGE_KEY)).not.toBeNull();
    });

    it('prefers an existing v2 object over legacy keys', () => {
        const storage = createMemoryStorageAdapter({
            gabor_start_level: '2',
            [SETTINGS_STORAGE_KEY]: JSON.stringify({ version: 2, gabor: { startLevel: 5 } }),
        });
        const repository = new SettingsRepository(storage);

        expect(repository.load().gabor.startLevel).toBe(5);
    });

    it('replaces corrupted JSON instead of failing', () => {
        const storage = createMemoryStorageAdapter({ [SETTINGS_STORAGE_KEY]: '{not json' });
        const repository = new SettingsRepository(storage);

        expect(() => repository.load()).not.toThrow();
        expect(JSON.parse(storage.get(SETTINGS_STORAGE_KEY) ?? '{}')).toMatchObject({ version: 2 });
    });

    it('keeps working when browser storage is unavailable', () => {
        expect(() => createLocalStorageAdapter().set('probe', 'x')).not.toThrow();
    });
});

