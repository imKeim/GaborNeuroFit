import { test, expect, type Page } from '@playwright/test';

/**
 * Task F: opening an accordion scrolls its panel into view, and a user who starts
 * scrolling right away must win. The reference used `scrollTo({ behavior: 'smooth' })`
 * and Chromium ran that animation on top of the wheel, so the sheet moved at the sum
 * of two speeds and then jumped. The reveal now yields to the first gesture.
 */
const body = (page: Page) => page.locator('#settings-modal .modal-scroll-body');
const scrollTop = (page: Page) => body(page).evaluate((el) => Math.round(el.scrollTop));
const headerTop = (page: Page, id: string) =>
    body(page).evaluate(
        (el, headerId) => Math.round(el.querySelector(`#${headerId}`)!.getBoundingClientRect().top - el.getBoundingClientRect().top),
        id
    );

/**
 * Puts the header just inside the bottom edge of the closed sheet: the click cannot
 * scroll on its own, and the reveal has a long way to go.
 */
async function placeHeader(page: Page, id: string): Promise<void> {
    await body(page).evaluate((el, headerId) => {
        el.scrollTop = 0;
        const header = el.querySelector<HTMLElement>(`#${headerId}`)!;
        const natural = header.getBoundingClientRect().top - el.getBoundingClientRect().top;
        // Fully visible, a little above the bottom edge of the scroll body.
        const inView = Math.max(80, el.clientHeight - header.offsetHeight - 24);
        el.scrollTop = natural - inView;
    }, id);
}

test.describe('reactive shell: the accordion reveal yields to the user', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    test('a wheel during the reveal leaves the sheet where the wheel put it', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-settings');
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);

        await placeHeader(page, 'accordion-header-2');
        await page.click('#accordion-header-2');
        // The gesture of a user who scrolls by muscle memory, inside the 220 ms wait.
        await page.mouse.wheel(0, 120);

        // Let the wheel delta itself land; the reveal would only start after it.
        await page.waitForTimeout(120);
        const left = await scrollTop(page);
        expect(left).toBeGreaterThan(0);

        // Nothing may push the sheet any further: the reveal is gone, not paused.
        await page.waitForTimeout(150);
        expect(await scrollTop(page)).toBe(left);

        // The header never reached the 12 px reveal line: the sheet is the wheel's.
        expect(await headerTop(page, 'accordion-header-2')).toBeGreaterThan(2 * 12);
    });

    test('without user input the opened header does end up in view', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-settings');
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);

        await placeHeader(page, 'accordion-header-2');
        await page.click('#accordion-header-2');

        // The 12 px gap of the reference, reached by the reveal alone.
        await expect.poll(() => headerTop(page, 'accordion-header-2'), { timeout: 3000 }).toBe(12);
        await page.waitForTimeout(150);
        expect(await headerTop(page, 'accordion-header-2')).toBe(12);
    });
});
