/**
 * @file accessibility.spec.ts
 * @description The clinical shell has to stay operable for a low-vision therapist, a
 * screen-reader user and a deaf patient. axe checks names, roles, states, landmarks
 * and relationships in the states a user actually meets.
 *
 * Two rules are held back on purpose, both recorded in
 * `docs/research/2026-12-14-accessibility-audit.md`:
 * - `color-contrast` waits for the visual decision on the accent palette;
 * - `aria-hidden-focus` is the legacy portal exception: the background is masked and
 *   Tab is trapped inside the dialog (`src/ui/portal.ts`), which is exercised by the
 *   dialog tests.
 */

import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
/**
 * `meta-viewport` is the deliberate clinical lock of `index.html`: pinch-zoom would
 * change the angular size of the Gabor patch and destroy the calibrated spatial
 * frequency. Desktop zoom is unaffected; an in-app interface scale is the agreed
 * low-vision route, tracked in the audit document.
 */
const PENDING_RULES = ['color-contrast', 'aria-hidden-focus', 'meta-viewport'];

async function violations(page: Page): Promise<string[]> {
    const { violations: found } = await new AxeBuilder({ page })
        .withTags(WCAG_TAGS)
        .disableRules(PENDING_RULES)
        .analyze();

    return found.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
}

async function expectClean(page: Page): Promise<void> {
    expect(await violations(page)).toEqual([]);
}

test.describe('accessibility: the shell is operable without sight or hearing', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'axe runs on Chromium');

    test('idle arena', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('#btn-start')).toBeVisible();
        await expectClean(page);
    });

    test('settings sheet', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-settings');
        await expect(page.locator('#settings-modal')).toBeVisible();
        await expectClean(page);
    });

    test('dashboard sheet', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-stats');
        await expect(page.locator('#stats-modal')).toBeVisible();
        await expectClean(page);
    });

    test('handbook sheet', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-info');
        await expect(page.locator('#info-modal')).toBeVisible();
        await expectClean(page);
    });

    test('synoptophore alignment', async ({ page }) => {
        await page.goto('/?mode=synoptophore');
        // The primary button pulses while the block is fresh, so it never becomes
        // "stable" for a pointer click. Space is the keyboard path a screen-reader
        // user takes anyway, and it exercises the same HUD action.
        await page.keyboard.press('Space');
        await expect(page.locator('#container')).toHaveAttribute('data-synop-state', 'align');
        await expectClean(page);
    });

    test('paused session', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-pause');
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'true');
        await expectClean(page);
    });

    test.describe('phone portrait', () => {
        test.use({ viewport: { width: 360, height: 640 } });

        test('idle arena', async ({ page }) => {
            await page.goto('/');
            await expect(page.locator('#btn-start')).toBeVisible();
            await expectClean(page);
        });
    });
});
