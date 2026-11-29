import { test, expect, type Page } from '@playwright/test';

/**
 * Task H acceptance: the top button of the calibration bar keeps its whole focus
 * ring. `12-calibration.css` pins `#btn-fusion-test` to the top of the scroll body
 * with `order: -1` and clips that body with `overflow: hidden !important`, so the
 * 3 px `:focus-visible` ring used to lose its top side — in `main@a77e82e` too.
 *
 * The fix is inline on the scroll body (`margin-top: -3px; padding-top: 3px`): the
 * border box grows 3 px upward, the padding returns the content, the negative margin
 * cancels the height change. The test therefore also proves the invariant that made
 * the fix safe — dropping those two declarations again changes the clip window only.
 */
test.describe('calibration sheet: the focus ring of the top button', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    const RING = '0px 0px 0px 3px';

    /** Every box the fix may and may not move, in one read of the live page. */
    const geometry = (page: Page) =>
        page.evaluate(() => {
            const body = document.querySelector('#settings-modal .modal-scroll-body') as HTMLElement;
            const button = document.getElementById('btn-fusion-test') as HTMLElement;
            const content = document.querySelector('#settings-modal .modal-content') as HTMLElement;
            const bodyBox = body.getBoundingClientRect();
            const buttonBox = button.getBoundingClientRect();
            const contentBox = content.getBoundingClientRect();
            return {
                contentTop: contentBox.top,
                contentHeight: contentBox.height,
                bodyTop: bodyBox.top,
                buttonTop: buttonBox.top,
                // The ring width that has to fit between the button and the clip line.
                clipGap: buttonBox.top - bodyBox.top,
                inlineMarginTop: body.style.marginTop,
                inlinePaddingTop: body.style.paddingTop,
            };
        });

    /** The same read with the inline fix removed — the geometry of `7bcd429`. */
    const geometryWithoutFix = (page: Page) =>
        page.evaluate(() => {
            const body = document.querySelector('#settings-modal .modal-scroll-body') as HTMLElement;
            const button = document.getElementById('btn-fusion-test') as HTMLElement;
            const content = document.querySelector('#settings-modal .modal-content') as HTMLElement;
            const saved = [body.style.marginTop, body.style.paddingTop];
            body.style.marginTop = '';
            body.style.paddingTop = '';
            const bodyBox = body.getBoundingClientRect();
            const buttonBox = button.getBoundingClientRect();
            const contentBox = content.getBoundingClientRect();
            body.style.marginTop = saved[0];
            body.style.paddingTop = saved[1];
            return {
                contentTop: contentBox.top,
                contentHeight: contentBox.height,
                bodyTop: bodyBox.top,
                buttonTop: buttonBox.top,
                clipGap: buttonBox.top - bodyBox.top,
            };
        });

    /** Pure keyboard reach: `:focus-visible` only matches after a Tab. */
    const tabTo = async (page: Page, id: string, cap = 30): Promise<void> => {
        for (let press = 0; press < cap; press += 1) {
            await page.keyboard.press('Tab');
            if ((await page.evaluate(() => document.activeElement?.id)) === id) return;
        }
        throw new Error(`#${id} was not reachable with ${cap} Tab presses`);
    };

    const openCalibration = async (page: Page): Promise<void> => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/');
        await page.click('#btn-settings');
        await page.locator('#select-preset-mode .preset-card[data-value="binocular"]').click();
        await page.click('#accordion-header-4');
        await expect(page.locator('#accordion-content-4')).toBeVisible();
        // Click without Playwright's scroll-into-view or focus, like the parity harness.
        await page.evaluate(() => (document.getElementById('btn-fusion-test') as HTMLElement).click());
        await expect(page.locator('#settings-modal')).toHaveClass(/calibration-mode/);
        await expect(page.locator('#container')).toHaveClass(/calibration-active/);
        // The bar settles when the saved scroll is back at the top (a mid-reveal
        // offset would shift the button by a fraction of a pixel).
        await expect
            .poll(() =>
                page.evaluate(
                    () => (document.querySelector('#settings-modal .modal-scroll-body') as HTMLElement).scrollTop,
                ),
            )
            .toBe(0);
        // The rows of the bar animate their own margins for 200 ms after the swap
        // (`10-settings-forms.css`), so the button keeps sliding into place.
        await page.waitForTimeout(300);
    };

    test('keeps the whole ring of the L/R button inside the clip window', async ({ page }) => {
        await openCalibration(page);

        // The sheet is a bottom bar the moment calibration starts; its content must
        // not move while the keyboard walks the bar.
        const beforeFocus = await geometry(page);
        // The defect first: the clip line sat exactly on the button's top border.
        expect(beforeFocus.clipGap).toBeGreaterThanOrEqual(3);
        // The mechanism that buys the 3 px, on the frozen CSS layers.
        expect(beforeFocus.inlineMarginTop).toBe('-3px');
        expect(beforeFocus.inlinePaddingTop).toBe('3px');

        await tabTo(page, 'btn-fusion-test');
        const button = page.locator('#btn-fusion-test');
        await expect(button).toBeFocused();

        const focused = await geometry(page);
        // The ring hangs 3 px above the button box, so the clip line must sit above it.
        expect(focused.clipGap).toBeGreaterThanOrEqual(3);
        expect(focused.buttonTop).toBeCloseTo(beforeFocus.buttonTop, 1);
        expect(focused.contentTop).toBeCloseTo(beforeFocus.contentTop, 1);
        expect(focused.contentHeight).toBeCloseTo(beforeFocus.contentHeight, 1);

        // The ring is the standard one the rest of the sheet draws.
        expect(await button.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
        expect(await button.evaluate((element) => getComputedStyle(element).boxShadow)).toContain(RING);

        // The fix is exact: without the two declarations the clip window loses
        // exactly the ring and nothing else moves.
        const withoutFix = await geometryWithoutFix(page);
        expect(withoutFix.clipGap).toBeCloseTo(0, 1);
        expect(withoutFix.buttonTop).toBeCloseTo(focused.buttonTop, 1);
        expect(withoutFix.contentTop).toBeCloseTo(focused.contentTop, 1);
        expect(withoutFix.contentHeight).toBeCloseTo(focused.contentHeight, 1);

        // Leaving the test hands the sheet back untouched.
        await page.keyboard.press('Escape');
        await expect(page.locator('#settings-modal')).not.toHaveClass(/calibration-mode/);
        const restored = await geometry(page);
        expect(restored.inlineMarginTop).toBe('');
        expect(restored.inlinePaddingTop).toBe('');
        expect(restored.contentHeight).toBeGreaterThan(beforeFocus.contentHeight);
    });

    test('covers a sheet that is already in calibration mode when it reopens', async ({ page }) => {
        await openCalibration(page);

        // Escape leaves the test but keeps the sheet; the bar becomes a dialog again.
        await page.keyboard.press('Escape');
        await expect(page.locator('#settings-modal')).not.toHaveClass(/calibration-mode/);
        await expect
            .poll(() => geometry(page).then((box) => box.inlinePaddingTop))
            .toBe('');

        // Re-entering re-arms the same inline pair, without a fresh mount.
        await page.click('#btn-fusion-test');
        await expect(page.locator('#settings-modal')).toHaveClass(/calibration-mode/);
        const reopened = await geometry(page);
        expect(reopened.clipGap).toBeGreaterThanOrEqual(3);
        expect(reopened.inlineMarginTop).toBe('-3px');
        expect(reopened.inlinePaddingTop).toBe('3px');
    });
});
