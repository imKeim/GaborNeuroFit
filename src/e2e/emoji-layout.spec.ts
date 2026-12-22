import { test, expect, type Page } from '@playwright/test';

import { openSettingsSheet } from './support/settings-sheet';

/**
 * Emoji layout contract of the settings sheet and clinical handbook: bare Twemoji
 * icons in a compact 20 px rail, text hanging from one column, no circular plates,
 * puzzle replacing the gamepad in help rows, and nested medal rows whose emoji
 * serve as their own markers (no second bullet).
 */

const RAIL_WIDTH = 20;
const RAIL_GAP = 8;

async function openHandbook(page: Page): Promise<void> {
    await page.click('#btn-info');
    await expect(page.locator('#info-modal')).toHaveClass(/modal-open/);
    await expect(page.locator('#info-modal .modal-content')).toBeVisible();
}

test.describe('emoji rails without plates', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'emoji geometry is verified on Chromium');

    test('settings help rows keep bare Twemoji in a compact rail and hang the text', async ({ page }) => {
        await page.goto('/');
        await openSettingsSheet(page);
        // Let the 300 ms modal scale-in finish before measuring CSS pixels.
        await page.waitForTimeout(400);

        const help = page.locator('.settings-help[data-i18n-html="helpLang"]').first();
        await expect(help.locator('.settings-help__row')).toHaveCount(3);

        const geometry = await help.locator('.settings-help__row').first().evaluate((row) => {
            const icon = row.querySelector('.settings-help__icon') as HTMLElement;
            const text = row.querySelector('.settings-help__text') as HTMLElement;
            const img = icon.querySelector('img.emoji') as HTMLImageElement;
            const iconRect = icon.getBoundingClientRect();
            const textRect = text.getBoundingClientRect();
            const imgRect = img.getBoundingClientRect();
            return {
                gap: textRect.left - iconRect.right,
                railWidth: iconRect.width,
                imgWidth: imgRect.width,
                iconBg: getComputedStyle(icon).backgroundColor,
                iconBorder: getComputedStyle(icon).borderTopWidth,
                imgSrc: img.getAttribute('src'),
            };
        });

        expect(geometry.railWidth).toBe(RAIL_WIDTH);
        expect(Math.abs(geometry.gap - RAIL_GAP)).toBeLessThanOrEqual(0.5);
        expect(geometry.imgWidth).toBe(20);
        expect(geometry.iconBg).toBe('rgba(0, 0, 0, 0)');
        expect(geometry.iconBorder).toBe('0px');
        expect(geometry.imgSrc).toMatch(/\/emojis\/1f3e5\.svg$/);

        const helpImages = await page.locator('#settings-modal .settings-help__icon img.emoji').evaluateAll((images) =>
            images.map((image) => image.getAttribute('src') ?? '')
        );
        expect(helpImages.some((src) => src.endsWith('/1f9e9.svg'))).toBe(true);
        expect(helpImages.some((src) => src.endsWith('/1f3ae.svg'))).toBe(false);

        const header = page.locator('#accordion-header-2 .emoji-label');
        await expect(header).toHaveCount(1);
        const headerGap = await header.evaluate((label) => {
            const icon = label.querySelector('.emoji-label__icon') as HTMLElement;
            const text = label.querySelector('.emoji-label__text') as HTMLElement;
            return text.getBoundingClientRect().left - icon.getBoundingClientRect().right;
        });
        expect(Math.abs(headerGap - RAIL_GAP)).toBeLessThanOrEqual(0.5);
    });

    test('handbook headings and medal rows share the same bare rail and no extra bullets', async ({ page }) => {
        await page.goto('/');
        await openHandbook(page);
        await page.waitForTimeout(400);

        const heading = page.locator('#info-modal h4').last().locator('.emoji-label');
        await expect(heading).toHaveCount(1);
        const headingGeometry = await heading.evaluate((label) => {
            const icon = label.querySelector('.emoji-label__icon') as HTMLElement;
            const text = label.querySelector('.emoji-label__text') as HTMLElement;
            const img = icon.querySelector('img.emoji') as HTMLImageElement;
            return {
                gap: text.getBoundingClientRect().left - icon.getBoundingClientRect().right,
                railWidth: icon.getBoundingClientRect().width,
                imgWidth: img.getBoundingClientRect().width,
                imgSrc: img.getAttribute('src'),
            };
        });
        expect(headingGeometry.railWidth).toBe(RAIL_WIDTH);
        expect(Math.abs(headingGeometry.gap - RAIL_GAP)).toBeLessThanOrEqual(0.5);
        expect(headingGeometry.imgWidth).toBe(20);
        expect(headingGeometry.imgSrc).toMatch(/\/emojis\/1f9ed\.svg$/);

        const safety = page.locator('#info-safety-list');
        await expect(safety.locator(':scope > li')).toHaveCount(3);
        await expect(safety.locator('ul.info-medals > li')).toHaveCount(2);
        const medals = await safety.locator('ul.info-medals > li').evaluateAll((items) =>
            items.map((item) => {
                const style = getComputedStyle(item);
                const row = item.querySelector('.info-medal-row') as HTMLElement;
                const icon = item.querySelector('.info-medal-icon') as HTMLElement;
                const text = item.querySelector('.info-medal-text') as HTMLElement;
                const img = icon.querySelector('img.emoji') as HTMLImageElement;
                const before = getComputedStyle(row, '::before').content;
                return {
                    listStyle: style.listStyleType,
                    before,
                    gap: text.getBoundingClientRect().left - icon.getBoundingClientRect().right,
                    imgWidth: img.getBoundingClientRect().width,
                    src: img.getAttribute('src'),
                };
            })
        );
        expect(medals).toHaveLength(2);
        for (const medal of medals) {
            expect(medal.listStyle).toBe('none');
            expect(medal.before === 'none' || medal.before === 'normal').toBe(true);
            expect(Math.abs(medal.gap - RAIL_GAP)).toBeLessThanOrEqual(0.5);
            expect(medal.imgWidth).toBe(20);
        }
        expect(medals[0].src).toMatch(/\/emojis\/1f947\.svg$/);
        expect(medals[1].src).toMatch(/\/emojis\/1f948\.svg$/);
        await expect(safety.locator('ul.info-medals .info-medal-text').first()).toContainText(/Gold Medal|Золотая медаль/);
        await expect(safety.locator('ul.info-medals .info-medal-text').nth(1)).toContainText(/Silver Medal|Серебряная медаль/);
    });
});
