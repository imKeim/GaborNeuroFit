/**
 * @file accessibility.spec.ts
 * @description The clinical shell has to stay operable for a low-vision therapist, a
 * screen-reader user and a deaf patient. axe checks names, roles, states, landmarks
 * and relationships in the states a user actually meets.
 *
 * One rule is held back on purpose, recorded in
 * `docs/research/2026-12-14-accessibility-audit.md`:
 * - `meta-viewport` is the deliberate clinical lock of `index.html`.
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
const PENDING_RULES = ['meta-viewport'];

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
        const modal = page.locator('#settings-modal');
        await expect(modal).toBeVisible();
        // Contrast is checked on the settled sheet, not while its fade lowers opacity.
        await expect(modal).toHaveCSS('opacity', '1');
        await expectClean(page);
    });

    test('dashboard sheet', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-stats');
        const modal = page.locator('#stats-modal');
        await expect(modal).toBeVisible();
        await expect(modal).toHaveCSS('opacity', '1');
        await expectClean(page);
    });

    test('handbook sheet', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-info');
        const modal = page.locator('#info-modal');
        await expect(modal).toBeVisible();
        await expect(modal).toHaveCSS('opacity', '1');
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
        // Let the watermark finish its fade before evaluating its contrast.
        await expect(page.locator('#pause-watermark')).toHaveCSS('opacity', '1');
        await expectClean(page);
    });

    test('keeps the focus ring of the top dashboard control inside the scroll body', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/');
        await page.click('#btn-stats');
        const modal = page.locator('#stats-modal');
        await expect(modal).toBeVisible();
        await expect(modal).toHaveCSS('opacity', '1');

        let focused = false;
        for (let press = 0; press < 80; press++) {
            await page.keyboard.press('Tab');
            focused = await page.evaluate(() => document.activeElement?.id === 'select-active-profile');
            if (focused) break;
        }
        expect(focused, 'the profile select must be reachable with Tab').toBe(true);
        // The select transitions its border and ring for 200 ms.
        await page.waitForTimeout(250);

        const geometry = await page.evaluate(() => {
            const body = document.querySelector('#stats-modal .modal-scroll-body') as HTMLElement;
            const select = document.getElementById('select-active-profile') as HTMLElement;
            const bodyBox = body.getBoundingClientRect();
            const selectBox = select.getBoundingClientRect();
            const style = getComputedStyle(select);
            return {
                clipGap: selectBox.top - bodyBox.top,
                focusVisible: select.matches(':focus-visible'),
                boxShadow: style.boxShadow,
            };
        });
        expect(geometry.focusVisible).toBe(true);
        expect(geometry.boxShadow).toContain('rgb(102, 170, 255) 0px 0px 0px 3px');
        // The ring hangs 3 px above the control; the scroll clip line must sit above it.
        expect(geometry.clipGap).toBeGreaterThanOrEqual(3);
    });

    test('announces the answer outcome in a visually hidden live region', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({ version: 2, gabor: { static: true, autoAdvance: false } })
            );
        });
        await page.goto('/');
        await page.clock.runFor(600);

        const announcer = page.locator('#outcome-announcer');
        await expect(announcer).toHaveAttribute('role', 'status');
        await expect(announcer).toHaveAttribute('aria-live', 'polite');
        await expect(announcer).toHaveAttribute('aria-atomic', 'true');
        await expect(announcer).toHaveText('');
        const hidden = await announcer.evaluate((element) => {
            const style = getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            return style.position === 'absolute' && rect.width <= 1 && rect.height <= 1;
        });
        expect(hidden, 'the announcer must stay visually hidden').toBe(true);

        await page.locator('#btn-start').click({ force: true });
        await page.clock.runFor(260);
        await page.click('#btn-left');

        const overlay = page.locator('#flash-overlay');
        await expect(overlay).toHaveClass(/flash-(success|error)/);
        const flashClass = await overlay.getAttribute('class');
        const expected = flashClass?.includes('flash-success') ? 'Correct answer' : 'Wrong answer';
        await expect(announcer).toHaveText(expected);

        await page.clock.runFor(400);
        await expect(announcer).toHaveText('');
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
