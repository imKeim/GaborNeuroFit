import { test, expect, type Page } from '@playwright/test';

/**
 * Acceptance for the 20.12.2026 feedback wave:
 * - alert titles keep their semantic colour while the modal fades out;
 * - a click on the finished arena field resets the block and starts the next trial.
 * The synoptophore flicker phase is pinned deterministically in the unit tests
 * `synop-machine.test.ts` and `synop-loop.test.ts`.
 */
test.describe('feedback wave: dialogs and finished arena', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'clock checks run on Chromium');

    const container = (page: Page) => page.locator('#container');
    const start = (page: Page) => page.locator('#btn-start');

    test('keeps the alert header colour through the fade-out', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({ version: 2, system: { lang: 'en' }, gabor: { timerLimitMinutes: 1 } }),
            );
        });
        await page.goto('/');

        await page.click('#btn-timer-toggle');
        await page.clock.fastForward(61_000);
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);

        const title = page.locator('#custom-alert-title');
        const openColor = await title.evaluate((element) => getComputedStyle(element).color);
        expect(openColor).toBe('rgb(90, 167, 255)');

        await page.click('#btn-close-custom-alert');
        await page.clock.runFor(60);
        expect(await title.evaluate((element) => getComputedStyle(element).color)).toBe(openColor);
        await page.clock.runFor(300);
        expect(await title.evaluate((element) => getComputedStyle(element).color)).toBe(openColor);
    });

    test('Gabor: a click on the finished field clears the block and starts a flash', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { lang: 'en' },
                    gabor: { sessionLimit: 1, autoAdvance: false },
                }),
            );
        });
        await page.goto('/?mode=gabor');

        await page.click('#btn-start', { force: true });
        await page.clock.runFor(700);
        await page.click('#btn-left');
        await page.clock.runFor(400);
        await expect(container(page)).toHaveAttribute('data-session-completed', 'true');
        await page.clock.runFor(1000);
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
        await page.click('#btn-close-custom-alert');
        await page.clock.runFor(400);

        await page.locator('#container').click({ position: { x: 20, y: 20 } });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await page.clock.runFor(1500);
        await expect(start(page)).toHaveText(/Re-Flash/);
        await expect(page.locator('#score-text')).toContainText('Total: 0');
    });

    test('RDS: a click on the finished field clears the block and starts a stereogram', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { lang: 'en' },
                    rds: { sessionLimit: 1, autoAdvance: false },
                }),
            );
        });
        await page.goto('/?mode=rds');

        await page.click('#btn-start', { force: true });
        await page.clock.runFor(300);
        await page.click('#btn-left');
        await page.clock.runFor(400);
        await expect(container(page)).toHaveAttribute('data-session-completed', 'true');
        await page.clock.runFor(1000);
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
        await page.click('#btn-close-custom-alert');
        await page.clock.runFor(400);

        await page.locator('#container').click({ position: { x: 20, y: 20 } });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await page.clock.runFor(300);
        await expect(page.locator('#btn-left')).toBeEnabled();
        await expect(page.locator('#score-text')).toContainText('Total: 0');
    });

    test('synoptophore: a click on the won field clears the block and starts alignment', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { lang: 'en' },
                    gabor: { autoAdvance: false },
                    synop: { pullSpeed: 1000 },
                }),
            );
        });
        await page.goto('/?mode=synoptophore');

        await page.click('#btn-start', { force: true });
        await expect(start(page)).toHaveText(/Lock Fusion/);
        for (let step = 0; step < 3; step += 1) await page.keyboard.press('ArrowRight');
        await page.click('#btn-start', { force: true });
        await page.clock.runFor(3100);
        await expect(container(page)).toHaveAttribute('data-session-completed', 'true');

        await page.locator('#container').click({ position: { x: 20, y: 20 } });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await expect(container(page)).toHaveAttribute('data-synop-state', 'align');
        await expect(start(page)).toHaveText(/Lock Fusion/);
    });
});
