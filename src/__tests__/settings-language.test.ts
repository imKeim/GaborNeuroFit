/**
 * @file settings-language.test.ts
 * @description First launch must follow the browser language exactly like
 * `main@a77e82e`: only `en` and `ru` are known, everything else opens in English.
 * Stored settings always win over that fallback.
 */

import { describe, it, expect } from 'vitest';
import { migrateLegacy } from '../core/settings/migrate';
import { SETTINGS_STORAGE_KEY, SettingsRepository, resolveLanguage } from '../core/settings/settings-repository';
import { createMemoryStorageAdapter } from '../adapters/storage.local.adapter';

describe('resolveLanguage', () => {
    it('takes the primary subtag of a regional tag', () => {
        expect(resolveLanguage('ru-RU')).toBe('ru');
        expect(resolveLanguage('en-US')).toBe('en');
    });

    it('accepts a bare known language', () => {
        expect(resolveLanguage('ru')).toBe('ru');
        expect(resolveLanguage('en')).toBe('en');
    });

    it('is case insensitive, like the reference build', () => {
        expect(resolveLanguage('RU-ru')).toBe('ru');
        expect(resolveLanguage('EN')).toBe('en');
    });

    it('falls back to English for any other locale', () => {
        expect(resolveLanguage('de-DE')).toBe('en');
        expect(resolveLanguage('zh-Hans-CN')).toBe('en');
        expect(resolveLanguage('')).toBe('en');
        expect(resolveLanguage(undefined)).toBe('en');
    });
});

describe('first-run language fallback', () => {
    it('uses the browser language when nothing is stored', () => {
        const storage = createMemoryStorageAdapter();
        const repository = new SettingsRepository(storage, resolveLanguage('ru-RU'));

        expect(repository.load().system.lang).toBe('ru');
        expect(JSON.parse(storage.get(SETTINGS_STORAGE_KEY) ?? '{}')).toMatchObject({
            system: { lang: 'ru' },
        });
    });

    it('keeps an explicit English choice over a Russian fallback', () => {
        const repository = new SettingsRepository(createMemoryStorageAdapter({ gabor_lang: 'en' }), 'ru');

        expect(repository.load().system.lang).toBe('en');
    });

    it('keeps a stored v2 object over the fallback', () => {
        const storage = createMemoryStorageAdapter({
            [SETTINGS_STORAGE_KEY]: JSON.stringify({ version: 2, system: { lang: 'en' } }),
        });

        expect(new SettingsRepository(storage, 'ru').load().system.lang).toBe('en');
    });

    it('keeps English as the default for callers that pass no fallback', () => {
        expect(new SettingsRepository(createMemoryStorageAdapter()).load().system.lang).toBe('en');
        expect(migrateLegacy(() => null).system.lang).toBe('en');
    });
});
