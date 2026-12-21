/**
 * @file pomodoro-tomato.test.ts
 * @description The Pomodoro alert title must use the same Fluent tomato as the
 * top-bar capsule; the retired Twemoji tomato sprite is removed from the public
 * assets and from the offline asset inventory.
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import ru from '../i18n/ru.json';
import en from '../i18n/en.json';
import { splitLeadingEmoji } from '../ui/theme/emoji-text';
import { parseEmoji } from '../ui/theme/twemoji';

describe('Pomodoro alert tomato', () => {
    it('renders the title tomato with the Fluent asset used by the capsule', () => {
        const root = document.createElement('div');
        root.innerHTML = `<h2>${ru.titlePomodoro}</h2>`;
        parseEmoji(root);

        const image = root.querySelector('img.emoji') as HTMLImageElement | null;
        expect(image, 'title emoji becomes an image').not.toBeNull();
        expect(image?.getAttribute('src')).toMatch(/\/ui\/fluent-tomato-color\.svg$/);
        expect(image?.getAttribute('src')).not.toMatch(/1f345\.svg$/);
        expect(image?.alt).toBe('🍅');
    });

    it('retires the old Twemoji tomato sprite and keeps it out of the asset inventory', () => {
        expect(ru.titlePomodoro.startsWith('🍅')).toBe(true);
        expect(en.titlePomodoro.startsWith('🍅')).toBe(true);
        expect(existsSync('public/emojis/1f345.svg')).toBe(false);
        expect(existsSync('public/ui/fluent-tomato-color.svg')).toBe(true);
        const generator = readFileSync('scripts/generate-assets.ts', 'utf8');
        expect(generator).not.toContain('🍅');
    });

    it('gives every small modal title a leading emoji and a non-empty rail text', () => {
        const keys = [
            'titleDanger',
            'titleGold',
            'titleGoldRDS',
            'titleImportConfirm',
            'titlePomodoro',
            'titleSilver',
            'titleSilverRDS',
            'titleWarning',
        ] as const;
        for (const [name, dictionary] of [
            ['ru', ru],
            ['en', en],
        ] as const) {
            for (const key of keys) {
                const parts = splitLeadingEmoji(dictionary[key]);
                expect(parts.emoji, `${name}.${key} emoji`).not.toBe('');
                expect(parts.text.trim(), `${name}.${key} text`).not.toBe('');
            }
        }
    });
});
