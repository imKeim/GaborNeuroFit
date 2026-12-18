import { test, expect, type Page } from '@playwright/test';

/**
 * Opening a settings accordion expands the panel in place: the sheet must not
 * scroll itself, so the position the user chose stays exactly where it was.
 */
const body = (page: Page) => page.locator('#settings-modal .modal-scroll-body');
const scrollTop = (page: Page) => body(page).evaluate((el) => Math.round(el.scrollTop));

test.describe('settings accordion opens in place', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    test('leaves the sheet scroll position untouched when a panel expands', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-settings');
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);

        await body(page).evaluate((el) => {
            el.scrollTop = 140;
        });
        const before = await scrollTop(page);
        expect(before).toBe(140);

        // Click without Playwright's scroll-into-view, like the parity harness.
        await page.evaluate(() => (document.getElementById('accordion-header-2') as HTMLElement).click());
        await expect(page.locator('#accordion-content-2')).toBeVisible();

        // A former reveal started after 220 ms and moved the sheet for 240 ms.
        await page.waitForTimeout(400);
        expect(await scrollTop(page)).toBe(before);
    });
});
