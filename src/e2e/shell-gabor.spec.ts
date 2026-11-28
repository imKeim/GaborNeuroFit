import { test, expect } from '@playwright/test';

/**
 * Task 12 acceptance: the reactive shell drives a Gabor trial from the machine,
 * refuses illegal pauses and never leaves the player without a next stimulus.
 */
test.describe('reactive Gabor shell', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'WebGL shader verification runs on Chromium');

    test('reveals the stimulus, accepts an answer and advances', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await page.goto('/');

        const root = page.locator('#shell-root');
        await expect(root).toHaveAttribute('data-phase', 'idle');
        await expect(page.locator('#shell-primary')).toHaveText(/Start/);

        await page.click('#shell-primary');
        await expect(root).toHaveAttribute('data-phase', 'exposing', { timeout: 2000 });

        // Pause is structurally refused while the stimulus is on screen.
        await expect(page.locator('#shell-pause')).toBeDisabled();

        await expect(root).toHaveAttribute('data-phase', 'awaiting', { timeout: 2000 });
        await expect(page.locator('#shell-left')).toBeEnabled();

        await page.click('#shell-left');
        await expect(root).toHaveAttribute('data-total', '1');

        // Feedback, then the 900 ms auto-advance opens the next trial.
        await expect(root).toHaveAttribute('data-phase', /feedback|advancing/, { timeout: 2000 });
        await expect(root).toHaveAttribute('data-phase', 'awaiting', { timeout: 6000 });
        await expect(root).toHaveAttribute('data-total', '1');

        expect(errors).toEqual([]);
    });

    test('re-flashes the same trial without changing the score', async ({ page }) => {
        await page.goto('/');
        const root = page.locator('#shell-root');

        await page.click('#shell-primary');
        await expect(root).toHaveAttribute('data-phase', 'awaiting', { timeout: 3000 });

        await page.click('#shell-primary');
        await expect(root).toHaveAttribute('data-phase', 'exposing', { timeout: 2000 });
        await expect(root).toHaveAttribute('data-total', '0');
    });

    test('pauses and resumes while awaiting an answer', async ({ page }) => {
        await page.goto('/');
        const root = page.locator('#shell-root');

        await page.click('#shell-primary');
        await expect(root).toHaveAttribute('data-phase', 'awaiting', { timeout: 3000 });

        await page.keyboard.press('p');
        await expect(root).toHaveAttribute('data-paused', 'true');
        await expect(page.locator('#shell-left')).toBeDisabled();

        await page.keyboard.press('p');
        await expect(root).toHaveAttribute('data-paused', 'false');
        await expect(page.locator('#shell-left')).toBeEnabled();
    });

    test('completes the session at the trial limit and resets', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({ version: 2, gabor: { sessionLimit: 1 } }));
        });
        await page.goto('/');
        const root = page.locator('#shell-root');

        await page.click('#shell-primary');
        await expect(root).toHaveAttribute('data-phase', 'awaiting', { timeout: 3000 });
        await page.click('#shell-left');

        await expect(page.locator('#shell-banner')).toBeVisible({ timeout: 3000 });
        await expect(page.locator('#shell-primary')).toHaveText(/Reset Session/);

        await page.click('#shell-primary');
        await expect(root).toHaveAttribute('data-phase', 'idle');
        await expect(page.locator('#shell-banner')).toHaveCount(0);
    });
});

