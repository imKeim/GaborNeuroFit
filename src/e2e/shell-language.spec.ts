import { test, expect } from '@playwright/test';

/**
 * First launch must follow the browser language, exactly like `main@a77e82e`
 * (`src/store.ts:421-427`): a Russian machine opens in Russian, everything else
 * in English. Each test gets a fresh context, so no stored setting can mask the
 * first-run fallback. The label is read right after `domcontentloaded`, not only
 * once the shell settles: `main` never shows English before translating.
 */
const SETTINGS_TITLE = { ru: 'Панель настроек', en: 'Configuration Panel' } as const;

/** Boot-time labels, recorded before any assertion can let the app settle. */
const recordTitles = `
    window.__settingsTitles = [];
    const record = () => {
        const text = document.querySelector('#settingsTitle')?.textContent?.trim();
        if (text && !window.__settingsTitles.includes(text)) window.__settingsTitles.push(text);
    };
    new MutationObserver(record).observe(document, {
        childList: true,
        subtree: true,
        characterData: true,
    });
    document.addEventListener('DOMContentLoaded', record);
`;

test.describe('first launch follows the browser language', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'boot checks run on Chromium');

    test.describe('ru-RU browser', () => {
        test.use({ locale: 'ru-RU' });

        test('boots in Russian without an English first paint', async ({ page }) => {
            await page.addInitScript(recordTitles);
            await page.goto('/', { waitUntil: 'domcontentloaded' });

            expect(await page.evaluate(() => document.querySelector('#settingsTitle')?.textContent?.trim())).toBe(
                SETTINGS_TITLE.ru
            );

            await expect(page.locator('#settingsTitle')).toHaveText(SETTINGS_TITLE.ru);
            await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
            expect(await page.evaluate(() => (window as { __settingsTitles?: string[] }).__settingsTitles)).toEqual([
                SETTINGS_TITLE.ru,
            ]);

            await page.click('#btn-settings');
            await expect(page.locator('#select-lang .pill-btn[data-value="ru"]')).toHaveClass(/active/);
            await expect(page.locator('#select-lang .pill-btn[data-value="en"]')).not.toHaveClass(/active/);
        });
    });

    test.describe('en-US browser', () => {
        test.use({ locale: 'en-US' });

        test('boots in English', async ({ page }) => {
            await page.goto('/', { waitUntil: 'domcontentloaded' });

            await expect(page.locator('#settingsTitle')).toHaveText(SETTINGS_TITLE.en);
            await expect(page.locator('html')).toHaveAttribute('lang', 'en');

            await page.click('#btn-settings');
            await expect(page.locator('#select-lang .pill-btn[data-value="en"]')).toHaveClass(/active/);
        });
    });
});
