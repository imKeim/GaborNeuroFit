import { test, expect } from '@playwright/test';

/**
 * Task 13 acceptance: stereopsis and vergence run on their own machines, the
 * synoptophore arena is actually painted, and locking at the geometric center is
 * refused instead of silently accepted.
 */
test.describe('reactive shell: stereopsis and vergence', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'WebGL canvas verification runs on Chromium');

    const paintedPixels = (page: import('@playwright/test').Page): Promise<number> =>
        page.evaluate(() => {
            const arena = document.getElementById('shell-arena');
            const overlay = arena?.querySelectorAll('canvas')[1];
            if (!overlay) return 0;
            const context = overlay.getContext('2d');
            if (!context) return 0;
            const data = context.getImageData(0, 0, overlay.width, overlay.height).data;
            let painted = 0;
            for (let index = 3; index < data.length; index += 4) {
                if (data[index] > 0) painted += 1;
            }
            return painted;
        });

    test('starts, answers and advances a stereogram', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await page.goto('/?shell=next&mode=rds');
        const root = page.locator('#shell-root');

        await expect(root).toHaveAttribute('data-mode', 'rds');
        await expect(root).toHaveAttribute('data-phase', 'idle');
        await expect(page.locator('#shell-primary')).toHaveText(/Start Stereogram/);

        await page.click('#shell-primary');
        await expect(root).toHaveAttribute('data-phase', 'awaiting', { timeout: 3000 });
        await expect(page.locator('#shell-primary')).toBeDisabled();
        expect(await paintedPixels(page)).toBeGreaterThan(10000);

        await page.click('#shell-left');
        await expect(root).toHaveAttribute('data-total', '1');
        await expect(root).toHaveAttribute('data-phase', 'awaiting', { timeout: 6000 });
        await expect(page.locator('#shell-primary')).toHaveText(/Next Stereogram/);

        expect(errors).toEqual([]);
    });

    test('paints vergence targets, refuses a center lock and finishes with a slip', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await page.goto('/?shell=next&mode=synoptophore');
        const root = page.locator('#shell-root');

        await expect(root).toHaveAttribute('data-mode', 'synoptophore');
        await expect(page.locator('#shell-primary')).toHaveText(/Start Alignment/);

        await page.click('#shell-primary');
        await expect(root).toHaveAttribute('data-phase', 'aligning', { timeout: 3000 });

        // Regression for the blank synoptophore arena observed before the refactor.
        expect(await paintedPixels(page)).toBeGreaterThan(1000);

        // Locking without a deviation must stay in alignment.
        await page.click('#shell-primary');
        await expect(root).toHaveAttribute('data-phase', 'aligning');

        for (let press = 0; press < 8; press += 1) await page.keyboard.press('ArrowRight');
        await expect(page.locator('#shell-score')).toContainText('8');

        await page.click('#shell-primary');
        await expect(root).toHaveAttribute('data-phase', 'pulling', { timeout: 3000 });
        await expect(page.locator('#shell-pause')).toBeDisabled();

        await page.click('#shell-primary');
        await expect(root).toHaveAttribute('data-phase', 'completed', { timeout: 3000 });
        await expect(page.locator('#shell-primary')).toHaveText(/Reset Session/);

        expect(errors).toEqual([]);
    });
});
