import { test, expect, type Page } from '@playwright/test';

/**
 * Task 14 acceptance: settings are edited live, persist, restore the fields lost
 * during the previous migration, and the alignment test runs over a live arena.
 */
test.describe('reactive shell: settings and alignment test', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'WebGL canvas verification runs on Chromium');

    const paintedPixels = (page: Page): Promise<number> =>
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

    test('changes language and anaglyph live, then persists them', async ({ page }) => {
        await page.goto('/');
        const root = page.locator('#shell-root');

        await page.click('#shell-settings');
        await expect(page.locator('#settings-modal')).toBeVisible();
        await expect(root).toHaveAttribute('data-paused', 'true');

        await page.click('[data-setting="lang"][data-value="ru"]');
        await expect(page.locator('#settings-modal .panel__title')).toHaveText('Настройки терапии');

        await page.click('[data-setting="anaglyph"][data-value="false"]');
        await expect(page.locator('[data-setting="anaglyph"][data-value="false"]')).toHaveClass(/row__pill--active/);

        await page.click('#settings-ok');
        await expect(root).toHaveAttribute('data-paused', 'false');
        await expect(page.locator('#shell-primary')).toHaveText(/Старт/);

        await page.click('#shell-settings');
        await expect(page.locator('#settings-modal .panel__title')).toHaveText('Настройки терапии');
        await expect(page.locator('[data-setting="anaglyph"][data-value="false"]')).toHaveClass(/row__pill--active/);
        await expect(page.locator('[data-setting="anaglyph"][data-value="true"]')).not.toHaveClass(/row__pill--active/);
    });

    test('applies clinical preset templates to dependent toggles', async ({ page }) => {
        await page.goto('/');
        await page.click('#shell-settings');

        await page.click('[data-preset="flicker"]');

        await expect(page.locator('[data-setting="static"][data-value="true"]')).toHaveClass(/row__pill--active/);
        await expect(page.locator('[data-setting="flicker"][data-value="true"]')).toHaveClass(/row__pill--active/);
        await expect(page.locator('[data-setting="anaglyph"][data-value="true"]')).toHaveClass(/row__pill--active/);
        await expect(page.locator('[data-setting="crowding"][data-value="true"]')).toHaveClass(/row__pill--active/);
    });

    test('runs the alignment test over a live arena and restores the modal on exit', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await page.goto('/');
        const root = page.locator('#shell-root');

        await page.click('#shell-settings');
        await page.click('#btn-fusion-test');

        await expect(root).toHaveAttribute('data-fusion', 'true');
        await expect(page.locator('.shell__overlay')).toHaveClass(/shell__overlay--clear/);
        expect(await paintedPixels(page)).toBeGreaterThan(5000);
        await expect(page.locator('#settings-modal')).toHaveClass(/panel--translucent/);

        await page.keyboard.press('Escape');
        await expect(page.locator('#settings-modal')).toHaveCount(0);
        await expect(root).toHaveAttribute('data-fusion', 'false');
        await expect(root).toHaveAttribute('data-paused', 'false');

        expect(errors).toEqual([]);
    });

    test('persists the selected modality across reloads', async ({ page }) => {
        await page.goto('/');
        const root = page.locator('#shell-root');

        await page.click('#shell-settings');
        await page.click('[data-tab="rds"]');
        await page.click('#settings-ok');
        await expect(root).toHaveAttribute('data-mode', 'rds');

        await page.reload();
        await expect(root).toHaveAttribute('data-mode', 'rds');
        await expect(page.locator('#shell-primary')).toHaveText(/Stereogram/);
    });

    test('switches modality from the tabs and forces anaglyph for stereopsis', async ({ page }) => {
        await page.goto('/');
        const root = page.locator('#shell-root');

        await page.click('#shell-settings');
        await page.click('[data-tab="rds"]');

        await expect(root).toHaveAttribute('data-mode', 'rds');
        await expect(page.locator('[data-setting="anaglyph"][data-value="true"]')).toHaveClass(/row__pill--active/);

        await page.click('[data-tab="synoptophore"]');
        await expect(root).toHaveAttribute('data-mode', 'synoptophore');
        await expect(page.locator('[data-setting="lock-x"]').first()).toBeVisible();

        await page.click('#settings-ok');
        await expect(root).toHaveAttribute('data-mode', 'synoptophore');
        await expect(page.locator('#shell-primary')).toHaveText(/Start Alignment/);
    });
});

