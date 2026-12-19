import { test, expect, type Page } from '@playwright/test';

/**
 * Switching the therapy mode, protocol or stage mid-game must never leave the old
 * patch behind under a changed cross and must not press Start on the patient's
 * behalf: the old trial is dropped and the new choice waits at its idle start
 * screen until the user explicitly starts it.
 */
const container = (page: Page) => page.locator('#container');
const start = (page: Page) => page.locator('#btn-start');
const clickStart = (page: Page) => start(page).click({ force: true });

const overlayPixels = (page: Page): Promise<{ opaque: number; painted: number; total: number }> =>
    page.evaluate(() => {
        const canvas = document.getElementById('overlayCanvas') as HTMLCanvasElement;
        const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
        let opaque = 0;
        let painted = 0;
        for (let index = 3; index < data.length; index += 4) {
            if (data[index] > 0) painted += 1;
            if (data[index] === 255) opaque += 1;
        }
        return { opaque, painted, total: canvas.width * canvas.height };
    });

test.describe('mid-game mode and stage switches', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    test('Gabor mid-trial → RDS clears the patch and waits at the start screen', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { mode: 'gabor', lang: 'en' },
                    gabor: { preset: 'flicker', startLevel: 5 },
                    rds: { autoAdvance: false },
                })
            );
        });
        await page.goto('/');
        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });
        await expect(container(page)).toHaveAttribute('data-app-mode', 'gabor');

        await page.click('#btn-settings');
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);
        await page.click('#settings-tab-rds');
        await expect(container(page)).toHaveAttribute('data-app-mode', 'rds');
        await page.click('#btn-close-settings');

        // Closing the sheet returns to the RDS start screen; nothing starts on its own.
        await expect(start(page)).toHaveText(/Start Stereogram/);
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'true');
        await page.waitForTimeout(500);
        await expect(start(page)).toHaveText(/Start Stereogram/);
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'true');

        // Only an explicit Start launches the stereogram; the full noise field then owns the overlay.
        await clickStart(page);
        await expect(start(page)).toHaveText(/Stereogram in Progress/, { timeout: 3000 });
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'false');
        const overlay = await overlayPixels(page);
        expect(overlay.opaque).toBe(overlay.total);
    });

    test('RDS mid-trial → Gabor clears the noise field and waits at the start screen', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { mode: 'rds', lang: 'en' },
                    gabor: { preset: 'flicker', startLevel: 5 },
                    rds: { autoAdvance: false, permanentCross: true },
                })
            );
        });
        await page.goto('/?mode=rds');
        await clickStart(page);
        await expect(start(page)).toHaveText(/Stereogram in Progress/, { timeout: 3000 });
        await expect(container(page)).toHaveAttribute('data-app-mode', 'rds');

        await page.click('#btn-settings');
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);
        await page.click('#settings-tab-gabor');
        await page.click('#btn-close-settings');

        await expect(start(page)).toHaveText(/Start Flash/);
        await expect(container(page)).toHaveAttribute('data-app-mode', 'gabor');
        await expect(container(page)).toHaveAttribute('data-level', '5');
        await page.waitForTimeout(500);
        await expect(start(page)).toHaveText(/Start Flash/);

        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });
        await page.waitForTimeout(250);
        // Only the fusion-lock frame may remain on the overlay: no RDS noise survives.
        const overlay = await overlayPixels(page);
        expect(overlay.painted).toBeLessThan(20000);
        expect(overlay.painted).toBeGreaterThan(0);
    });

    test('changing the starting stage mid-trial waits at idle at the new stage', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { mode: 'gabor', lang: 'en' },
                    gabor: {
                        preset: 'custom',
                        startLevel: 5,
                        static: true,
                        flicker: false,
                        fusionLock: false,
                        permanentCross: true,
                        autoAdvance: false,
                        crowding: { enabled: false, dynamic: false },
                    },
                })
            );
        });
        await page.goto('/');
        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });
        await page.waitForTimeout(250);
        // The cross changes with the stage; hide it only for the patch comparison.
        await page.addStyleTag({ content: '#cross { visibility: hidden; }' });
        const before = await container(page).screenshot();
        expect(await page.evaluate(() => getComputedStyle(document.getElementById('cross')!).fontSize)).toBe('18px');

        await page.click('#btn-settings');
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);
        await page.click('#accordion-header-2');
        await expect(page.locator('#accordion-content-2')).toBeVisible();
        await page.click('#select-start-level .pill-btn[data-value="1"]');
        await page.click('#btn-close-settings');

        // The stage label and the cross jump to level 1, but the new trial starts only on demand.
        await expect(container(page)).toHaveAttribute('data-level', '1');
        await expect
            .poll(() => page.evaluate(() => getComputedStyle(document.getElementById('cross')!).fontSize))
            .toBe('42px');
        await expect(start(page)).toHaveText(/Start Flash/);
        await page.waitForTimeout(400);
        await expect(start(page)).toHaveText(/Start Flash/);

        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });
        await page.waitForTimeout(250);
        const after = await container(page).screenshot();
        expect(before.equals(after)).toBe(false);
    });

    test('Gabor mid-trial → synoptophore waits at the alignment start screen', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { mode: 'gabor', lang: 'en' },
                    gabor: { preset: 'flicker', startLevel: 5 },
                })
            );
        });
        await page.goto('/');
        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });

        await page.click('#btn-settings');
        await page.click('#settings-tab-synop');
        await expect(container(page)).toHaveAttribute('data-app-mode', 'synoptophore');
        await page.click('#btn-close-settings');

        await expect(start(page)).toHaveText(/Start Alignment/);
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await page.waitForTimeout(500);
        await expect(start(page)).toHaveText(/Start Alignment/);

        await clickStart(page);
        await expect(start(page)).toHaveText(/Lock Fusion/, { timeout: 3000 });
    });
});
