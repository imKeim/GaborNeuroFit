import { test, expect, type Page } from '@playwright/test';

/**
 * Task 9 acceptance: the shared dialog portal (`src/ui/portal.ts`) is the single
 * implementation of `main:src/ui/modal.ts` for every modal — inert background,
 * `body.modal-is-open`, the Tab trap and focus return. These checks run on real
 * Chromium against the real DOM, so removing any of the three breaking pieces fails
 * here instead of being discovered by reading the module.
 */
const wrapper = (page: Page) => page.locator('#app-wrapper');
const body = (page: Page) => page.locator('body');

/** `true` when the browser's active element sits inside `selector`. */
const focusInside = (page: Page, selector: string) =>
    page.evaluate((query) => {
        const host = document.querySelector(query);
        return Boolean(host && document.activeElement && host.contains(document.activeElement));
    }, selector);

/** Tab (or Shift+Tab) many times and require the focus to stay in the dialog. */
async function expectTrap(page: Page, selector: string, steps: number, shift = false): Promise<void> {
    for (let step = 0; step < steps; step++) {
        await page.keyboard.press(shift ? 'Shift+Tab' : 'Tab');
        expect(await focusInside(page, selector), `focus escaped ${selector} after ${step + 1} Tab`).toBe(true);
    }
}

test.describe('dialog portal: mask, trap and focus return', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'focus and aria checks run on Chromium');

    test('traps focus in the settings sheet and restores the trigger', async ({ page }) => {
        await page.goto('/');

        await page.click('#btn-settings');
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);

        // The background is inert and the dialog owns the focus.
        await expect(wrapper(page)).toHaveAttribute('inert', '');
        await expect(wrapper(page)).not.toHaveAttribute('aria-hidden', 'true');
        await expect(body(page)).toHaveClass(/modal-is-open/);
        await expect.poll(() => focusInside(page, '#settings-modal')).toBe(true);
        const backgroundFocusable = await page.evaluate(() => {
            const background = document.getElementById('btn-mute');
            background?.focus();
            return document.activeElement === background;
        });
        expect(backgroundFocusable, 'a background control must not take focus').toBe(false);

        // Tab cycles inside the dialog: no escape to the top bar behind the mask.
        await expectTrap(page, '#settings-modal', 40);
        await expectTrap(page, '#settings-modal', 8, true);

        // The boundary is where the trap actually matters: the last control wraps
        // to the first and Shift+Tab from the first wraps back to the last.
        await page.locator('#btn-close-settings').focus();
        await page.keyboard.press('Tab');
        await expect(page.locator('#settings-tab-gabor')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(page.locator('#btn-close-settings')).toBeFocused();

        // Closing the sheet drops the mask, the body class and returns to the trigger.
        await page.click('#btn-close-settings');
        await expect(page.locator('#settings-modal')).not.toHaveClass(/modal-open/);
        await expect(wrapper(page)).not.toHaveAttribute('inert', '');
        await expect(body(page)).not.toHaveClass(/modal-is-open/);
        await expect(page.locator('#btn-settings')).toBeFocused();
    });

    test('retries the hand-off while the first control is still hidden', async ({ page }) => {
        await page.goto('/');
        // The dialog becomes visible at once, but its first control refuses focus for
        // 250 ms — longer than the single 50 ms hand-off tick. `step-end` makes the
        // window deterministic instead of depending on a slow cold load.
        await page.addStyleTag({
            content: '#settings-modal .tab-btn { transition: visibility 0.25s step-end; }',
        });

        await page.click('#btn-settings');
        await expect(page.locator('#settings-modal .tab-btn.active')).toBeFocused({ timeout: 1_000 });
    });

    test('a control focused by the user keeps the focus from the retry chain', async ({ page }) => {
        await page.goto('/');
        // The tab becomes reachable in the middle of the retry window (~200 ms), so an
        // unguarded late attempt would steal the focus back from the user.
        await page.addStyleTag({
            content: '#settings-modal .tab-btn { transition: visibility 0.15s step-end; }',
        });

        await page.click('#btn-settings');
        await page.locator('#btn-close-settings').focus();
        await page.waitForTimeout(400);

        await expect(page.locator('#btn-close-settings')).toBeFocused();
    });

    test('a confirmation over the dashboard keeps the mask and restores each layer', async ({ page }) => {
        await page.goto('/');

        await page.click('#btn-stats');
        await expect(page.locator('#stats-modal')).toHaveClass(/modal-open/);
        await expect(wrapper(page)).toHaveAttribute('inert', '');
        await expect(body(page)).toHaveClass(/modal-is-open/);

        await page.click('#btn-clear-history');
        await expect(page.locator('#custom-confirm-modal')).toHaveClass(/modal-open/);
        await expect(wrapper(page)).toHaveAttribute('inert', '');
        await expect(body(page)).toHaveClass(/modal-is-open/);
        await expect.poll(() => focusInside(page, '#custom-confirm-modal')).toBe(true);

        // The dialog on top traps too; the dashboard behind it does not steal focus.
        await expectTrap(page, '#custom-confirm-modal', 12);

        // Both edges of the two-button cycle are inside the dialog.
        await page.locator('#btn-confirm-no').focus();
        await page.keyboard.press('Tab');
        await expect(page.locator('#btn-confirm-yes')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(page.locator('#btn-confirm-no')).toBeFocused();

        // No answers the question: the trigger inside the still-open dashboard gets
        // the focus back, and the mask stays because the dashboard still needs it.
        await page.click('#btn-confirm-no');
        await expect(page.locator('#custom-confirm-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#btn-clear-history')).toBeFocused();
        await expect(wrapper(page)).toHaveAttribute('inert', '');
        await expect(body(page)).toHaveClass(/modal-is-open/);

        // Closing the last dialog removes the mask and returns to its own trigger.
        await page.click('#btn-close-stats');
        await expect(page.locator('#stats-modal')).not.toHaveClass(/modal-open/);
        await expect(wrapper(page)).not.toHaveAttribute('inert', '');
        await expect(body(page)).not.toHaveClass(/modal-is-open/);
        await expect(page.locator('#btn-stats')).toBeFocused();
    });

    test('clicking the dimmed backdrop closes each sheet like OK', async ({ page }) => {
        await page.goto('/');

        for (const [button, modal] of [
            ['#btn-info', '#info-modal'],
            ['#btn-settings', '#settings-modal'],
            ['#btn-stats', '#stats-modal'],
        ] as const) {
            await page.click(button);
            await expect(page.locator(modal)).toHaveClass(/modal-open/);
            await page.locator(modal).click({ position: { x: 8, y: 8 } });
            await expect(page.locator(modal)).not.toHaveClass(/modal-open/);
            await expect(wrapper(page)).not.toHaveAttribute('inert', '');
            await expect(body(page)).not.toHaveClass(/modal-is-open/);
            await expect(page.locator(button)).toBeFocused();
        }

        // A click inside the sheet content must not dismiss it.
        await page.click('#btn-stats');
        await page.locator('#stats-modal .modal-content').click({ position: { x: 24, y: 24 } });
        await expect(page.locator('#stats-modal')).toHaveClass(/modal-open/);
        await page.click('#btn-close-stats');
    });
});
