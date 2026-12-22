/**
 * @file emoji-layout.test.ts
 * @description Final emoji layout contract: bare Twemoji (no circular plates),
 * puzzle replacing the dark gamepad in help copy, nested medal list markup in the
 * handbook, and the parser that turns `<br>` help rows into icon-rail rows.
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import ru from '../i18n/ru.json';
import en from '../i18n/en.json';
import { splitHelpRows, splitLeadingEmoji } from '../ui/theme/emoji-text';

describe('emoji-led text parser', () => {
    it('splits a leading emoji from the heading text', () => {
        expect(splitLeadingEmoji('🧭 Золотые правила')).toEqual({
            emoji: '🧭',
            text: 'Золотые правила',
        });
        expect(splitLeadingEmoji('🧩 Сложность.')).toEqual({
            emoji: '🧩',
            text: 'Сложность.',
        });
        expect(splitLeadingEmoji('⏱️ Управление.')).toEqual({
            emoji: '⏱️',
            text: 'Управление.',
        });
    });

    it('splits help HTML into one emoji-led row per sentence', () => {
        const rows = splitHelpRows(ru.helpAnaglyph);
        expect(rows).toHaveLength(3);
        expect(rows.map((row) => row.emoji)).toEqual(['🏥', '🧩', '🧭']);
        expect(rows[0].html.startsWith('<strong>Назначение.</strong>')).toBe(true);
        expect(rows[1].html.startsWith('<strong>Сложность.</strong>')).toBe(true);
        expect(rows[2].html.startsWith('<strong>Рекомендация.</strong>')).toBe(true);
        expect(rows.some((row) => row.html.includes('<br'))).toBe(false);
    });
});

describe('puzzle replaces the dark gamepad in help copy', () => {
    it('uses 🧩 in both dictionaries and ships the Twemoji asset', () => {
        for (const [name, dictionary] of [
            ['ru', ru],
            ['en', en],
        ] as const) {
            const helpEntries = Object.entries(dictionary).filter(([key]) => key.startsWith('help'));
            expect(helpEntries.length, `${name} help entries`).toBeGreaterThan(0);
            for (const [key, value] of helpEntries) {
                expect(value, `${name}.${key} still uses the gamepad`).not.toContain('🎮');
            }
            expect(dictionary.helpAnaglyph, `${name}.helpAnaglyph`).toContain('🧩');
        }
        expect(existsSync('public/emojis/1f9e9.svg')).toBe(true);
        const puzzle = readFileSync('public/emojis/1f9e9.svg', 'utf8');
        expect(puzzle).toContain('viewBox="0 0 36 36"');
        expect(puzzle).toContain('fill="#78B159"');
    });
});

describe('handbook safety list', () => {
    it('keeps two nested medal rows under the Medals lead-in and lists gold before silver', () => {
        expect(ru.infoSafetyText).toContain('<strong>Медали:</strong>');
        expect(ru.infoSafetyText).toContain('<ul class="info-medals">');
        expect(ru.infoSafetyText.match(/class="info-medal-row"/g)).toHaveLength(2);
        expect(ru.infoSafetyText).toContain('🥈');
        expect(ru.infoSafetyText).toContain('🥇');
        expect(ru.infoSafetyText.indexOf('🥇')).toBeLessThan(ru.infoSafetyText.indexOf('🥈'));
        expect(ru.infoSafetyText.indexOf('Золотая медаль')).toBeLessThan(ru.infoSafetyText.indexOf('Серебряная медаль'));

        expect(en.infoSafetyText).toContain('<strong>Medals:</strong>');
        expect(en.infoSafetyText).toContain('<ul class="info-medals">');
        expect(en.infoSafetyText.match(/class="info-medal-row"/g)).toHaveLength(2);
        expect(en.infoSafetyText).toContain('🥈');
        expect(en.infoSafetyText).toContain('🥇');
        expect(en.infoSafetyText.indexOf('🥇')).toBeLessThan(en.infoSafetyText.indexOf('🥈'));
        expect(en.infoSafetyText.indexOf('Gold Medal')).toBeLessThan(en.infoSafetyText.indexOf('Silver Medal'));
    });
});
