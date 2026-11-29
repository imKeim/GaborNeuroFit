import { test, expect } from '@playwright/test';

import { observeHint } from './support/hints';

/**
 * Status bar contract of `main:src/ui/hint.ts` (design decision 2): a hint takes over
 * the mode line instead of the mode text, gameplay onboarding is shown once per page
 * load for 1.2 s, hover hints live 2.5 s and retreat 100 ms after the pointer leaves,
 * and a hint that replaces another one rolls over instead of leaving an empty line.
 */
test.describe('status bar hints', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'hint timings run on Chromium');

    const bar = (page: import('@playwright/test').Page) => page.locator('#mode-status-bar');
    const hint = (page: import('@playwright/test').Page) => page.locator('#status-hint');

    /**
     * The reference build pulses the idle trigger (`start-pulse`), so Playwright's
     * "element is stable" check would wait forever on the first press.
     */
    const clickStart = (page: import('@playwright/test').Page) =>
        page.locator('#btn-start').click({ force: true });

    test('gameplay onboarding is shown once per page load', async ({ page }) => {
        await page.goto('/');
        await expect(bar(page)).not.toHaveClass(/hint-mode/);

        // Start watching before the click: on a cold server the click call itself can
        // outlast the 1.2 s hint budget, so the observer holds the proof instead of a
        // post-click assertion that would arrive after the hint retired.
        const observed = observeHint(page);
        await clickStart(page);
        expect(await observed).toMatch(/Start/i);

        // 1.2 s budget, then the mode line is back.
        await expect(bar(page)).not.toHaveClass(/hint-mode/, { timeout: 4000 });
        await expect(hint(page)).toBeEmpty();

        // A second trial must not repeat the onboarding hint.
        await clickStart(page);
        await page.waitForTimeout(600);
        await expect(bar(page)).not.toHaveClass(/hint-mode/);
    });

    test('a hover hint retires when the pointer leaves', async ({ page }) => {
        await page.goto('/');

        await page.hover('#btn-mute');
        await expect(bar(page)).toHaveClass(/hint-mode/);
        await expect(hint(page)).toHaveText(/Sound/i);

        await page.mouse.move(640, 300);
        await expect(bar(page)).not.toHaveClass(/hint-mode/, { timeout: 2000 });
        await expect(hint(page)).toBeEmpty();
    });

    test('a hover hint retires on its own after 2.5 s', async ({ page }) => {
        await page.goto('/');

        await page.hover('#btn-info');
        await expect(bar(page)).toHaveClass(/hint-mode/);
        await expect(hint(page)).toHaveText(/Handbook/i);
        await expect(bar(page)).not.toHaveClass(/hint-mode/, { timeout: 5000 });
    });

    test('the paused pause button announces the resume', async ({ page }) => {
        await page.goto('/');

        await page.keyboard.press('p');
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'true');

        // The pause action owns the bar for 2 s (action lock), as in the reference.
        await expect(bar(page)).not.toHaveClass(/hint-mode/, { timeout: 5000 });

        await page.hover('#btn-pause');
        await expect(bar(page)).toHaveClass(/hint-mode/);
        await expect(hint(page)).toHaveText(/Resume/i);
    });

    test('a second hint during the roll never blanks the line', async ({ page }) => {
        await page.goto('/');

        await page.hover('#btn-info');
        await expect(bar(page)).toHaveClass(/hint-mode/);
        await expect(hint(page)).not.toBeEmpty();

        // Replace the hint while it is already displayed: the text is swapped
        // behind the roll animation, so the line is never empty.
        await page.hover('#btn-stats');
        await page.waitForTimeout(120);
        await expect(hint(page)).not.toBeEmpty();
        await page.waitForTimeout(300);
        await expect(hint(page)).not.toBeEmpty();
        await expect(bar(page)).toHaveClass(/hint-mode/);

        await expect(bar(page)).not.toHaveClass(/hint-mode/, { timeout: 6000 });
        await expect(hint(page)).toBeEmpty();
    });
});
