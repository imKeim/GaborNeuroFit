import { test, expect } from '@playwright/test';

/**
 * Acceptance: the reactive shell drives a Gabor trial from the machine, refuses
 * illegal pauses and never leaves the player without a next stimulus.
 *
 * The assertions read the legacy observables of the restored frame (`#btn-start`
 * text and classes, `#container` data attributes, scoreline) instead of the retired
 * test hooks of the redesigned shell.
 */
test.describe('reactive Gabor shell', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'WebGL shader verification runs on Chromium');

    const container = (page: import('@playwright/test').Page) => page.locator('#container');
    const start = (page: import('@playwright/test').Page) => page.locator('#btn-start');

    /**
     * The reference build pulses the idle trigger (`start-pulse`), so Playwright's
     * "element is stable" check would wait forever on the first press.
     */
    const clickStart = (page: import('@playwright/test').Page) => start(page).click({ force: true });

    test('reveals the stimulus, accepts an answer and advances', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await page.goto('/');

        await expect(container(page)).toHaveAttribute('data-app-mode', 'gabor');
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'true');
        await expect(container(page)).toHaveAttribute('data-cross-state', 'hidden');
        await expect(start(page)).toHaveText(/Start/);
        await expect(start(page)).toBeEnabled();
        await expect(start(page)).toHaveClass(/start-pulse/);

        await clickStart(page);

        // The stimulus is on screen: the curtain melts and the pause is refused.
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'false', { timeout: 2000 });
        await expect(page.locator('#btn-pause')).toBeDisabled();

        // The flash ended and the player is asked for a direction.
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });
        await expect(start(page)).toBeEnabled();

        await page.click('#btn-left');
        await expect(page.locator('#score-text')).toContainText('Total: 1');

        // Feedback, then the 900 ms auto-advance opens the next trial.
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 6000 });
        await expect(page.locator('#score-text')).toContainText('Total: 1');

        expect(errors).toEqual([]);
    });

    test('re-flashes the same trial without changing the score', async ({ page }) => {
        await page.goto('/');

        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });

        await clickStart(page);
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'false', { timeout: 2000 });
        await expect(page.locator('#score-text')).toContainText('Total: 0');
    });

    test('pauses and resumes while awaiting an answer', async ({ page }) => {
        await page.goto('/');

        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });

        await page.keyboard.press('p');
        await expect(container(page)).toHaveAttribute('data-paused', 'true');
        await expect(container(page)).toHaveClass(/paused-state/);
        await expect(page.locator('#pause-watermark')).toHaveClass(/active/);
        await expect(page.locator('#btn-left')).toBeDisabled();

        await page.keyboard.press('p');
        await expect(container(page)).toHaveAttribute('data-paused', 'false');
        await expect(page.locator('#btn-left')).toBeEnabled();
    });

    test('completes the session at the trial limit and resets', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({ version: 2, gabor: { sessionLimit: 1 } }));
        });
        await page.goto('/');

        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });
        await page.click('#btn-left');

        // Victory state: the top bar locks and the trigger becomes the reset.
        await expect(start(page)).toHaveClass(/victory-pulse/, { timeout: 3000 });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'true');
        await expect(page.locator('#top-bar')).toHaveClass(/locked-state/);
        await expect(start(page)).toHaveText(/Reset Session/);

        // `main:src/controller/gabor.ts`: the silver award dialog closes the run.
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('#custom-alert-title')).toContainText('Session Complete');
        await expect(page.locator('#custom-alert-text')).toContainText('You completed 1 attempts');
        await page.click('#btn-close-custom-alert');
        await expect(page.locator('#custom-alert-modal')).not.toHaveClass(/modal-open/);

        await clickStart(page);
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await expect(start(page)).toHaveClass(/start-pulse/);
        await expect(start(page)).toHaveText(/Start/);
    });

    test('leaves Space and Enter to the focused HUD button', async ({ page }) => {
        await page.goto('/');
        await expect(start(page)).toHaveText(/Start/);

        // `main:controls.ts` lets the browser activate a focused button. Enter on the
        // settings trigger opens the sheet instead of starting a trial behind it.
        await page.focus('#btn-settings');
        await page.keyboard.press('Enter');
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('#score-text')).toContainText('Total: 0');
        await expect(page.locator('#container')).toHaveAttribute('data-curtain-active', 'true');

        await page.keyboard.press('Escape');
        await expect(page.locator('#settings-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#btn-settings')).toBeFocused();

        // Space on the mute trigger toggles the sound and does nothing else.
        const muted = () =>
            page.evaluate(() => {
                const raw = localStorage.getItem('gnf.settings.v2');
                return raw ? (JSON.parse(raw) as { system: { muted: boolean } }).system.muted : null;
            });
        const before = await muted();
        await page.focus('#btn-mute');
        await page.keyboard.press(' ');
        await expect.poll(muted).toBe(!before);
        await expect(start(page)).toHaveText(/Start/);
        await expect(page.locator('#score-text')).toContainText('Total: 0');
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'true');
    });
});
