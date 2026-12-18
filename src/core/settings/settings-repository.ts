/**
 * @file settings-repository.ts
 * @description Loads and stores the validated settings tree. First launch migrates
 * legacy keys; every later launch reads the versioned object. Corrupted JSON is
 * treated as "no settings yet" and replaced by a migration or defaults.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { StoragePort } from '../../ports/storage.port';
import type { Language } from '../types/clinical';
import { migrateLegacy } from './migrate';
import { normalizeSettings } from './normalize';
import { parseSettings, SETTINGS_VERSION, type SettingsV2 } from './schema';

export const SETTINGS_STORAGE_KEY = 'gnf.settings.v2';

/**
 * Picks the first-launch interface language from the browser locale.
 *
 * Mirrors `main:src/store.ts:421-427` exactly: the primary subtag is compared
 * against the only two translated languages, everything else opens in English.
 * It is a *fallback* only — stored settings always win in the repository.
 *
 * @param browser `navigator.language`, possibly missing outside a browser
 */
export function resolveLanguage(browser: string | undefined): Language {
    const primary = (browser ?? '').split('-')[0].toLowerCase();
    return primary === 'ru' ? 'ru' : 'en';
}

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
                    // A v2 tree still has to satisfy the cross-field invariants: the UI
                    // writes only resolved trees, but storage can be edited by hand or
                    // written by an older build. Both synoptophore locks on at once left
                    // the alignment unable to move or lock the target at all.
                    return normalizeSettings(parseSettings(candidate));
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
