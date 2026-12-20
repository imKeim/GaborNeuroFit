/**
 * @file sunglasses-emoji.test.ts
 * @description The 3D Balance preset used the black sunglasses 🕶️ whose dark
 * glyph vanished on the dark shell. The agreed fix is the stock Twemoji round
 * smiley with sunglasses 😎 instead of repainting the glasses asset. This pins
 * the chosen emoji in both dictionaries and the local asset inventory.
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import ru from '../i18n/ru.json';
import en from '../i18n/en.json';

describe('3D Balance sunglasses emoji', () => {
    it('uses the round smiley with sunglasses in both dictionaries', () => {
        expect(ru.lblCompactPresetBinocular).toBe('😎 3D Баланс');
        expect(ru.lblSettingGroup4).toBe('😎 Настройка 3D-баланса');
        expect(en.lblCompactPresetBinocular).toBe('😎 3D Balance');
        expect(en.lblSettingGroup4).toBe('😎 Binocular 3D Setup');
    });

    it('ships the Twemoji asset and leaves the original glasses asset untouched', () => {
        expect(existsSync('public/emojis/1f60e.svg')).toBe(true);
        const smiley = readFileSync('public/emojis/1f60e.svg', 'utf8');
        expect(smiley).toContain('viewBox="0 0 36 36"');
        expect(smiley).toContain('fill="#FFCC4D"');
        expect(smiley).toContain('fill="#292F33"');

        const glasses = readFileSync('public/emojis/1f576.svg', 'utf8');
        expect(glasses).toContain('viewBox="0 0 36 36"');
        expect(glasses).not.toContain('<circle');
        expect(glasses).toContain('fill="#31373D"');
    });
});
