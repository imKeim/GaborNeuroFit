import { test, expect, type Page } from '@playwright/test';

/**
 * Task 3 acceptance: the restored settings sheet opens over the paused shell,
 * edits the live settings tree through the legacy pills, keeps the modality and
 * the language across reloads, and closes through the legacy OK button.
 */
const openSheet = (page: Page) => page.click('#btn-settings');
const activePill = (page: Page, group: string, value: string) =>
    page.locator(`#${group} .pill-btn[data-value="${value}"]`);

test.describe('reactive shell: legacy settings sheet', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    test('opens the sheet over a paused session and closes with OK', async ({ page }) => {
        await page.goto('/');

        await openSheet(page);
        await expect(page.locator('#settings-modal')).toBeVisible();
        await expect(page.locator('#settingsTitle')).toHaveText('Configuration Panel');
        await expect(page.locator('body')).toHaveClass(/modal-is-open/);
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'true');

        await page.click('#btn-close-settings');
        await expect(page.locator('#settings-modal')).toHaveCount(0);
        await expect(page.locator('body')).not.toHaveClass(/modal-is-open/);
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'false');
    });

    test('switches the interface language live and keeps it after reload', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        await activePill(page, 'select-lang', 'ru').click();
        await expect(page.locator('#settingsTitle')).toHaveText('Панель настроек');
        await expect(activePill(page, 'select-lang', 'ru')).toHaveClass(/active/);
        await expect(activePill(page, 'select-lang', 'en')).not.toHaveClass(/active/);

        await page.click('#btn-close-settings');
        await expect(page.locator('#btn-start')).toHaveText(/Старт/);

        await page.reload();
        await openSheet(page);
        await expect(page.locator('#settingsTitle')).toHaveText('Панель настроек');
        await expect(activePill(page, 'select-lang', 'ru')).toHaveClass(/active/);
    });

    test('binds the limit, timer and mono-audio pills to the settings tree', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        await activePill(page, 'select-session-limit', '40').click();
        await expect(activePill(page, 'select-session-limit', '40')).toHaveClass(/active/);
        await expect(activePill(page, 'select-session-limit', '80')).not.toHaveClass(/active/);

        await activePill(page, 'select-timer-limit', '5').click();
        await expect(activePill(page, 'select-timer-limit', '5')).toHaveClass(/active/);

        await activePill(page, 'select-mono-audio', 'true').click();
        await expect(activePill(page, 'select-mono-audio', 'true')).toHaveClass(/active/);

        await page.click('#btn-close-settings');
        await page.reload();
        await openSheet(page);

        await expect(activePill(page, 'select-session-limit', '40')).toHaveClass(/active/);
        await expect(activePill(page, 'select-timer-limit', '5')).toHaveClass(/active/);
        await expect(activePill(page, 'select-mono-audio', 'true')).toHaveClass(/active/);
    });

    test('applies a clinical preset to the dependent Gabor rows', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        const preset = page.locator('#select-preset-mode .preset-card[data-value="flicker"]');
        await preset.click();
        await expect(preset).toHaveClass(/active/);
        await expect(preset).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#select-preset-mode .preset-card[data-value="occlusion"]')).toHaveAttribute(
            'aria-pressed',
            'false'
        );

        await expect(page.locator('#select-static .pill-btn[data-value="true"]')).toHaveClass(/active/);
        await expect(page.locator('#select-flicker .pill-btn[data-value="true"]')).toHaveClass(/active/);
        await expect(page.locator('#select-flash-duration .pill-btn[data-value="adaptive"]')).toHaveClass(/active/);
        await expect(page.locator('#select-stage-advance .pill-btn[data-value="true"]')).toHaveClass(/active/);
    });

    test('switches the modality from the tabs and keeps it after reload', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        await expect(page.locator('#settings-tab-gabor')).toHaveClass(/active/);

        await page.click('#settings-tab-rds');
        await expect(page.locator('#settings-tab-rds')).toHaveClass(/active/);
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'rds');
        await expect(page.locator('#select-rds-session-limit')).toBeVisible();
        await expect(page.locator('#select-session-limit')).toBeHidden();

        await page.click('#settings-tab-synop');
        await expect(page.locator('#settings-tab-synop')).toHaveClass(/active/);
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'synoptophore');
        await expect(page.locator('#select-rds-session-limit')).toBeHidden();

        await page.click('#settings-tab-gabor');
        await expect(page.locator('#select-session-limit')).toBeVisible();

        await page.click('#btn-close-settings');
        await expect(page.locator('#btn-start')).toHaveText(/Start Flash/);

        await page.click('#btn-settings');
        await page.click('#settings-tab-rds');
        await page.click('#btn-close-settings');
        await page.reload();
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'rds');
        await expect(page.locator('#btn-start')).toHaveText(/Start Stereogram/);
    });
});
