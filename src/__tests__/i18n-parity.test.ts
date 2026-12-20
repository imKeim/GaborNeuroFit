/**
 * @file i18n-parity.test.ts
 * @description The two dictionaries must describe the same interface. A key added to
 * one language and forgotten in the other fails here, not in production.
 */

import { describe, it, expect } from 'vitest';
import en from '../i18n/en.json';
import ru from '../i18n/ru.json';

const keysOf = (dictionary: Record<string, unknown>): string[] => Object.keys(dictionary).sort();

describe('i18n dictionaries', () => {
    it('have identical key sets', () => {
        expect(keysOf(ru)).toEqual(keysOf(en));
    });

    it('contain no empty translations', () => {
        const empty = [...Object.entries(en), ...Object.entries(ru)]
            .filter(([, value]) => typeof value === 'string' && value.trim().length === 0)
            .map(([key]) => key);
        expect(empty).toEqual([]);
    });

    it('cover every HUD label', async () => {
        const { HUD_LABELS } = await import('../core/hud/labels');
        const missing = Object.values(HUD_LABELS).filter((key) => !(key in en) || !(key in ru));
        expect(missing).toEqual([]);
    });

    it('uses Russian guillemets and required ё in Russian copy', () => {
        expect(ru.btnExportCSV).toBe('Экспорт CSV');
        expect(ru.exportSaved).toBe('Файл сохранён');
        expect(ru.csvHeaders).toContain('Счёт/Всего');
        expect(ru.helpTargetType).toContain('«Кольцо и точка»');
        expect(ru.helpTargetType).toContain('«Крест и квадрат»');
        expect(ru.helpFlashDuration).toContain('«Адаптивный»');
        expect(ru.helpRdsDynamic).toContain('«кипящего»');
        expect(ru.helpRdsPermanentCross).toContain('«погружение»');
        expect(ru.msgConfirmDelete).toContain('«{name}»');
        expect(ru.msgImportConfirm).toContain('«{name}»');
        expect(ru.msgProfileExists).toContain('«{name}»');
        for (const [key, value] of Object.entries(ru)) {
            // HTML attributes keep ASCII quotes; prose around Cyrillic must use «».
            expect(value, `${key} has straight quotes around Russian text`).not.toMatch(
                /['"](?=[А-Яа-яЁё])|(?<=[А-Яа-яЁё])['"]/
            );
        }
    });
});
