import { test, expect } from '@playwright/test';

import { observeHint } from './support/hints';

/**
 * Acceptance: onboarding hints, the portrait shield and a phone-sized layout that
 * keeps the arena and controls inside the viewport. The hints are a mode of the
 * status bar (`#mode-status-bar.hint-mode`), exactly like the reference build.
 */
test.describe('reactive shell: mobile viewport and hints', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: false });
    test.skip(({ browserName }) => browserName !== 'chromium', 'layout checks run on Chromium');

    /**
     * The reference build pulses the idle trigger (`start-pulse`), so Playwright's
     * "element is stable" check would wait forever on the first press.
     */
    const clickStart = (page: import('@playwright/test').Page) =>
        page.locator('#btn-start').click({ force: true });

    test('fits a phone portrait and blocks landscape', async ({ page }) => {
        await page.goto('/');

        await expect(page.locator('#app-wrapper')).toBeVisible();
        await expect(page.locator('#rotation-blocker')).toBeHidden();
        await expect(page.locator('#btn-start')).toBeVisible();

        const arena = await page.locator('#container').boundingBox();
        expect(arena).not.toBeNull();
        expect(arena!.y + arena!.height).toBeLessThan(844);

        await page.setViewportSize({ width: 844, height: 390 });
        await expect(page.locator('#rotation-blocker')).toBeVisible();
        await expect(page.locator('#rotation-text')).not.toBeEmpty();
        await expect(page.locator('#app-wrapper')).toBeHidden();

        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.locator('#rotation-blocker')).toBeHidden();
    });

    test('shows an onboarding hint on action and on hover, then hides it', async ({ page }) => {
        await page.goto('/');
        const bar = page.locator('#mode-status-bar');
        const hint = page.locator('#status-hint');

        await expect(bar).not.toHaveClass(/hint-mode/);

        // Watch from before the click: a cold server can spend more than the 1.2 s
        // hint budget inside `click()` itself, so the observer proves the hint
        // appeared even when its window closed before the click returned.
        const observed = observeHint(page);
        await clickStart(page);
        expect(await observed).toMatch(/Start/i);

        // 1.2 s gameplay budget: the status bar returns to mode/speed.
        await expect(bar).not.toHaveClass(/hint-mode/, { timeout: 5000 });
        await expect(hint).toBeEmpty();

        await page.hover('#btn-mute');
        await expect(bar).toHaveClass(/hint-mode/);
        await expect(hint).not.toBeEmpty();
    });
});
