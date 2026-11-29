import { test, expect, type Page } from '@playwright/test';

/**
 * Task 3 focus checks of the plan: the phone sheet must scroll inside itself with
 * the OK button reachable and the page underneath still, and accordion 2 must open
 * and close by pointer and keyboard and survive a tab switch.
 */
const openSheet = async (page: Page) => {
    await page.click('#btn-settings');
    // The portal hands focus to the dialog and, one fade-in tick later (~50 ms,
    // measured 25–30 ms on this machine), to the active tab. A keyboard action that
    // races that hand-off is lost: the header gets blurred mid-press and Enter does
    // nothing. Wait for the hand-off to settle before touching the keyboard.
    await expect(page.locator('#settings-tab-gabor')).toBeFocused();
};

test.describe('settings sheet on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    test('scrolls inside itself, keeps OK reachable and leaves the page still', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        const sheet = page.locator('#settings-modal');
        await expect(sheet).toBeVisible();

        const body = page.locator('#settings-modal .modal-scroll-body');
        const scrollable = await body.evaluate((element) => element.scrollHeight > element.clientHeight);
        expect(scrollable).toBe(true);

        await body.evaluate((element) => {
            element.scrollTop = element.scrollHeight;
        });
        await expect(page.locator('#btn-close-settings')).toBeVisible();

        expect(await page.evaluate(() => document.scrollingElement?.scrollTop ?? -1)).toBe(0);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);

        await page.click('#btn-close-settings');
        await expect(page.locator('#settings-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#settings-modal')).toBeHidden();
    });
});

test.describe('settings accordions', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    test('accordion 2 opens and closes by click, mirrors aria-expanded', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        const header = page.locator('#accordion-header-2');
        const content = page.locator('#accordion-content-2');
        const arrow = page.locator('#accordion-arrow-2');

        await expect(header).toHaveAttribute('aria-expanded', 'false');
        await expect(content).toBeHidden();

        await header.click();
        await expect(header).toHaveAttribute('aria-expanded', 'true');
        await expect(content).toBeVisible();
        await expect(arrow).toHaveClass(/active/);

        await header.click();
        await expect(header).toHaveAttribute('aria-expanded', 'false');
        await expect(content).toBeHidden();
        await expect(arrow).not.toHaveClass(/active/);
    });

    test('accordion 2 answers Enter and Space', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        const header = page.locator('#accordion-header-2');
        const content = page.locator('#accordion-content-2');

        await header.focus();
        await page.keyboard.press('Enter');
        await expect(header).toHaveAttribute('aria-expanded', 'true');
        await expect(content).toBeVisible();

        await header.focus();
        await page.keyboard.press(' ');
        await expect(header).toHaveAttribute('aria-expanded', 'false');
        await expect(content).toBeHidden();
    });

    test('the open accordion survives a tab switch inside the open sheet', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        const header = page.locator('#accordion-header-2');
        const content = page.locator('#accordion-content-2');

        await header.click();
        await expect(content).toBeVisible();

        await page.click('#settings-tab-synop');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'synoptophore');
        await expect(header).toBeHidden();

        await page.click('#settings-tab-gabor');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'gabor');
        await expect(header).toHaveAttribute('aria-expanded', 'true');
        await expect(content).toBeVisible();
    });
});
