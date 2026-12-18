import { test, expect, type Page } from '@playwright/test';

/**
 * Opening a settings accordion keeps auto-scrolling its header into view, but the
 * movement is instant: no smooth animation and no delayed start. The opened panel
 * lands at the 12 px reveal line in the same turn as the click.
 */
const body = (page: Page) => page.locator('#settings-modal .modal-scroll-body');
const scrollTop = (page: Page) => body(page).evaluate((el) => Math.round(el.scrollTop));
const headerTop = (page: Page, id: string) =>
    body(page).evaluate(
        (el, headerId) => Math.round(el.querySelector(`#${headerId}`)!.getBoundingClientRect().top - el.getBoundingClientRect().top),
        id
    );

/** Places the header near the bottom edge of the scroll body so the jump is long. */
async function placeHeader(page: Page, id: string): Promise<void> {
    await body(page).evaluate((el, headerId) => {
        el.scrollTop = 0;
        const header = el.querySelector<HTMLElement>(`#${headerId}`)!;
        const natural = header.getBoundingClientRect().top - el.getBoundingClientRect().top;
        const inView = Math.max(80, el.clientHeight - header.offsetHeight - 24);
        el.scrollTop = natural - inView;
    }, id);
}

test.describe('settings accordion jumps instantly into view', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    test('an opened header lands at the top at once and stays there', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-settings');
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);

        await placeHeader(page, 'accordion-header-2');
        const before = await scrollTop(page);
        expect(before).toBeGreaterThan(0);

        // Click in the same programmatic turn and read right after Vue's update:
        // an instant reveal has already jumped, a delayed smooth one has not moved.
        const immediate = await page.evaluate(async () => {
            const el = document.querySelector<HTMLElement>('#settings-modal .modal-scroll-body')!;
            const header = document.getElementById('accordion-header-2')!;
            header.click();
            await Promise.resolve();
            await Promise.resolve();
            return {
                scrollTop: Math.round(el.scrollTop),
                headerTop: Math.round(header.getBoundingClientRect().top - el.getBoundingClientRect().top),
            };
        });
        expect(Math.abs(immediate.headerTop - 12)).toBeLessThanOrEqual(1);
        expect(immediate.scrollTop).toBeGreaterThan(before);
        expect(immediate.scrollTop).toBeGreaterThan(before + 100);

        // No follow-up ease frames continue moving the sheet afterwards.
        await page.waitForTimeout(300);
        expect(await scrollTop(page)).toBe(immediate.scrollTop);
        expect(Math.abs((await headerTop(page, 'accordion-header-2')) - 12)).toBeLessThanOrEqual(1);
    });

    test('switching to another accordion jumps to its header immediately', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-settings');
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);

        await placeHeader(page, 'accordion-header-3');
        await page.evaluate(async () => {
            document.getElementById('accordion-header-3')!.click();
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(Math.abs((await headerTop(page, 'accordion-header-3')) - 12)).toBeLessThanOrEqual(1);

        // Open another panel higher up: its header replaces the old one at the top.
        await page.evaluate(async () => {
            document.getElementById('accordion-header-2')!.click();
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(Math.abs((await headerTop(page, 'accordion-header-2')) - 12)).toBeLessThanOrEqual(1);
    });
});
