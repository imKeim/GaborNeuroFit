/**
 * @file settings-repository.ts
 * @description Loads and stores the validated settings tree. First launch migrates
 * legacy keys; every later launch reads the versioned object. Corrupted JSON is
 * treated as "no settings yet" and replaced by a migration or defaults.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU GPL v3
 */

import type { StoragePort } from '../../ports/storage.port';
import type { Language } from '../types/clinical';
import { migrateLegacy } from './migrate';
import { parseSettings, SETTINGS_VERSION, type SettingsV2 } from './schema';

export const SETTINGS_STORAGE_KEY = 'gnf.settings.v2';

export class SettingsRepository {
    constructor(
        private readonly storage: StoragePort,
        private readonly fallbackLang: Language = 'en'
    ) {}

    /** Reads settings, migrating the legacy layout on first run. */
    load(): SettingsV2 {
        const stored = this.storage.get(SETTINGS_STORAGE_KEY);

        if (stored) {
            try {
                const parsed: unknown = JSON.parse(stored);
                const candidate = parsed as { version?: unknown } | null;
                if (candidate && candidate.version === SETTINGS_VERSION) {
                    return parseSettings(candidate);
                }
            } catch {
                /* corrupted JSON is replaced below */
            }
        }

        const migrated = migrateLegacy((key) => this.storage.get(key), this.fallbackLang);
        this.save(migrated);
        return migrated;
    }

    save(settings: SettingsV2): void {
        this.storage.set(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    }
}
