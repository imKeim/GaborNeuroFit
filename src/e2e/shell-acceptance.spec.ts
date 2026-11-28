import { test, expect } from '@playwright/test';

/**
 * Task 17 acceptance: onboarding hints, the portrait shield and a phone-sized
 * layout that keeps the arena and controls inside the viewport.
 */
test.describe('reactive shell: mobile viewport and hints', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: false });
    test.skip(({ browserName }) => browserName !== 'chromium', 'layout checks run on Chromium');

    test('fits a phone portrait and blocks landscape', async ({ page }) => {
        await page.goto('/');

        const root = page.locator('#shell-root');
        await expect(root).toBeVisible();
        await expect(page.locator('#shell-rotate')).toBeHidden();
        await expect(page.locator('#shell-primary')).toBeVisible();

        const arena = await page.locator('#shell-arena').boundingBox();
        expect(arena).not.toBeNull();
        expect(arena!.y + arena!.height).toBeLessThan(844);

        await page.setViewportSize({ width: 844, height: 390 });
        await expect(page.locator('#shell-rotate')).toBeVisible();
        await expect(page.locator('#shell-rotate')).not.toBeEmpty();

        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.locator('#shell-rotate')).toBeHidden();
    });

    test('shows an onboarding hint on action and on hover, then hides it', async ({ page }) => {
        await page.goto('/');

        await page.click('#shell-primary');
        await expect(page.locator('#shell-hint')).toBeVisible();
        await expect(page.locator('#shell-hint')).not.toBeEmpty();

        // 2.2 s display budget: the status bar returns to mode/speed.
        await expect(page.locator('#shell-hint')).toHaveCount(0, { timeout: 5000 });

        await page.hover('#shell-mute');
        await expect(page.locator('#shell-hint')).toBeVisible();
    });
});
