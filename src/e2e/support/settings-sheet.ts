import { expect, type Page } from '@playwright/test';

/**
 * Opens the settings sheet and waits until its active tab owns the focus.
 *
 * The portal focuses the dialog at once and its first control one fade-in tick
 * later (~50 ms), but `.tab-btn { transition: all 0.2s }` keeps the tab
 * `visibility: hidden` through the first half of the entrance. A hidden button
 * silently refuses focus, so on a cold server that single hand-off timer can land
 * inside the hidden window and never arrive: the focus stays on the dialog and a
 * keyboard action is lost. Keep offering the hand-off until the tab is focusable
 * instead of waiting for one contested timer.
 */
export async function openSettingsSheet(page: Page): Promise<void> {
    await page.click('#btn-settings');
    const tab = page.locator('#settings-tab-gabor');
    await expect(tab).toBeVisible();
    await expect
        .poll(
            async () => {
                await tab.focus();
                return tab.evaluate((element) => document.activeElement === element);
            },
            { timeout: 5_000 }
        )
        .toBe(true);
}
