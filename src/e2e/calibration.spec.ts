import { test, expect, type Page } from '@playwright/test';

/**
 * Task 6 acceptance: the 3D group of the settings sheet and the L/R calibration
 * flow behave like `main@a77e82e` — the test runs over the live arena, the sheet
 * turns into a bottom calibration bar, the nudge buttons step by exactly their
 * `data-nudge-step`, and the strong-eye balancer writes the field of the module
 * that is on screen.
 */
test.describe('reactive shell: binocular 3D setup and calibration', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    const openSheet = (page: Page) => page.click('#btn-settings');
    const pill = (page: Page, group: string, value: string) =>
        page.locator(`#${group} .pill-btn[data-value="${value}"]`);
    const preset = (page: Page, value: string) => page.locator(`#select-preset-mode .preset-card[data-value="${value}"]`);
    const strongSlider = (page: Page) => page.locator('#range-strong-attenuation');
    const strongLabel = (page: Page) => page.locator('#val-strong-attenuation');
    const nudge = (page: Page, target: string, dir: 1 | -1) =>
        page.locator(`.nudge-btn[data-nudge-target="${target}"][data-nudge-dir="${dir}"]`);

    /** Real pixels on the transparency layer, not a class assertion. */
    const paintedPixels = (page: Page): Promise<number> =>
        page.evaluate(() => {
            const overlay = document.getElementById('overlayCanvas') as HTMLCanvasElement | null;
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

    const storedSettings = (page: Page): Promise<Record<string, unknown>> =>
        page.evaluate(() => JSON.parse(localStorage.getItem('gnf.settings.v2') ?? '{}'));

    /** A dichoptic training tree: the 3D group leaves the inert monocular state. */
    const enterBinocular = async (page: Page): Promise<void> => {
        await page.goto('/');
        await openSheet(page);
        await preset(page, 'binocular').click();
        await expect(preset(page, 'binocular')).toHaveClass(/active/);
        await expect(page.locator('#accordion-header-4')).toHaveCSS('opacity', '1');
    };

    test('runs the L/R test over the live arena and returns to the sheet on Escape', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await enterBinocular(page);
        await page.click('#accordion-header-4');
        await expect(page.locator('#accordion-content-4')).toBeVisible();

        await page.click('#btn-fusion-test');

        // `main` turns the dialog into a bottom calibration bar and clears the blur:
        // the arena pattern must be visible through the sheet.
        const modal = page.locator('#settings-modal');
        await expect(modal).toHaveClass(/calibration-mode/);
        await expect(modal).toHaveClass(/modal-clear-backdrop/);
        await expect(modal).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        expect(await paintedPixels(page)).toBeGreaterThan(5000);

        await expect(page.locator('#container')).toHaveClass(/calibration-active/);
        await expect(page.locator('#container')).toHaveAttribute('data-cross-state', 'visible');
        await expect(page.locator('#pause-watermark')).not.toHaveClass(/active/);

        // `main:12-calibration.css` hides everything except the calibration rows.
        await expect(page.locator('#settings-mode-bar')).toBeHidden();
        await expect(page.locator('#settingsTitle')).toBeHidden();
        await expect(page.locator('#btn-close-settings')).toBeHidden();
        await expect(page.locator('#row-anaglyph-toggle')).toBeHidden();
        await expect(page.locator('#row-fusion-lock')).toBeHidden();
        await expect(page.locator('#anaglyph-settings-panel > .settings-row').nth(0)).toBeHidden();
        await expect(page.locator('#anaglyph-settings-panel > .settings-row').nth(1)).toBeHidden();
        await expect(page.locator('#row-strong-attenuation')).toBeVisible();
        await expect(page.locator('#slider-left-r')).toBeVisible();
        await expect(page.locator('#slider-right-g')).toBeVisible();
        await expect(page.locator('#slider-right-b')).toBeVisible();

        // The first Escape leaves the test, not the sheet (`main:onEscape`).
        await page.keyboard.press('Escape');
        await expect(modal).not.toHaveClass(/calibration-mode/);
        await expect(modal).toBeVisible();
        await expect(page.locator('#container')).not.toHaveClass(/calibration-active/);
        await expect(page.locator('#btn-fusion-test')).not.toHaveClass(/active/);
        await expect(page.locator('#pause-watermark')).toHaveClass(/active/);

        await page.keyboard.press('Escape');
        await expect(page.locator('#settings-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#settings-modal')).toBeHidden();
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'false');

        expect(errors).toEqual([]);
    });

    test('steps the strong-eye balancer by exactly five percent and clamps at 100', async ({ page }) => {
        await enterBinocular(page);
        await page.click('#accordion-header-4');

        await expect(strongSlider(page)).toHaveValue('30');
        await expect(strongLabel(page)).toHaveText('30%');

        await nudge(page, 'range-strong-attenuation', 1).click();
        await expect(strongSlider(page)).toHaveValue('35');
        await expect(strongLabel(page)).toHaveText('35%');

        await nudge(page, 'range-strong-attenuation', -1).click();
        await expect(strongSlider(page)).toHaveValue('30');

        // Escape has to clamp to the slider's own `max`, not run past it.
        await strongSlider(page).evaluate((element) => {
            const input = element as HTMLInputElement;
            input.value = '100';
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await expect(strongSlider(page)).toHaveValue('100');
        await nudge(page, 'range-strong-attenuation', 1).click();
        await expect(strongSlider(page)).toHaveValue('100');
        await expect(strongLabel(page)).toHaveText('100%');

        const tree = await storedSettings(page);
        expect((tree.hardware as { strongEyeContrastFactor: number }).strongEyeContrastFactor).toBe(1);
    });

    test('repeats the nudge while the button is held', async ({ page }) => {
        await enterBinocular(page);
        await page.click('#accordion-header-4');

        const plus = nudge(page, 'range-strong-attenuation', 1);
        // The opened accordion scrolls itself into view, so the box has to be read
        // after the sheet settles.
        await plus.hover();
        await page.waitForTimeout(300);
        const box = await plus.boundingBox();
        if (!box) throw new Error('nudge button is not laid out');
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        // 350 ms hold delay, then a 45 ms cadence: 650 ms is several steps.
        await page.waitForTimeout(650);
        await page.mouse.up();

        const value = Number(await strongSlider(page).inputValue());
        expect(value).toBeGreaterThan(45);
        expect(value % 5).toBe(0);

        const afterRelease = value;
        await page.waitForTimeout(200);
        await expect(strongSlider(page)).toHaveValue(String(afterRelease));
    });

    test('writes the synoptophore calibrators in synoptophore mode', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#settings-tab-synop');
        await page.click('#accordion-header-4');

        await expect(page.locator('#slider-left-r')).toHaveValue('255');
        await expect(page.locator('#val-calib-r')).toHaveText('+128');

        await nudge(page, 'slider-left-r', -1).click();
        await expect(page.locator('#slider-left-r')).toHaveValue('254');
        await expect(page.locator('#val-calib-r')).toHaveText('+127');

        const tree = await storedSettings(page);
        const hardware = tree.hardware as {
            calibrators: { r: number };
            synopCalibrators: { r: number };
        };
        expect(hardware.synopCalibrators.r).toBe(254);
        expect(hardware.calibrators.r).toBe(255);

        // The balance row follows the same rule.
        await nudge(page, 'range-strong-attenuation', 1).click();
        await expect(strongLabel(page)).toHaveText('35%');
        const after = await storedSettings(page);
        expect((after.synop as { strongEyeContrastFactor: number }).strongEyeContrastFactor).toBe(0.35);
        expect((after.hardware as { strongEyeContrastFactor: number }).strongEyeContrastFactor).toBe(0.3);
    });

    test('keeps the 3D group inert outside a dichoptic preset', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        const header = page.locator('#accordion-header-4');
        const content = page.locator('#accordion-content-4');
        const panel = page.locator('#anaglyph-settings-panel');

        // Default tree: occlusion preset, 3D off — the reference dims the header and
        // makes it unfocusable, and the panel is greyed out instead of removed.
        await expect(header).toHaveCSS('opacity', '0.35');
        await expect(header).toHaveCSS('pointer-events', 'none');
        await expect(header).toHaveAttribute('tabindex', '-1');
        // `main` keeps the panel in flow and only greys it out; the collapsed
        // accordion clips it, so visibility belongs to the content, not the panel.
        await expect(panel).toHaveCSS('display', 'block');
        await expect(panel).toHaveCSS('opacity', '0.4');
        await expect(page.locator('#select-red-side')).toHaveCSS('pointer-events', 'none');
        await expect(pill(page, 'select-anaglyph', 'false')).toHaveClass(/active/);
        await expect(pill(page, 'select-red-side', 'left')).toBeDisabled();
        await expect(strongSlider(page)).toBeDisabled();
        await expect(page.locator('#btn-fusion-test')).toBeDisabled();

        // A programmatic click bypasses pointer-events, so the guard must live in the
        // handler; the keyboard path is refused by the same rule.
        await header.evaluate((element) => (element as HTMLElement).click());
        await expect(content).toBeHidden();
        // The sheet hands focus to its first control 50 ms after opening; let that
        // land before stealing focus for the keyboard path.
        await expect(page.locator('#settings-tab-gabor')).toBeFocused();
        await header.focus();
        await page.keyboard.press('Enter');
        await expect(content).toBeHidden();

        // Leaving the monocular preset restores the group without opening it.
        await preset(page, 'binocular').click();
        await expect(header).toHaveCSS('opacity', '1');
        await expect(header).toHaveCSS('pointer-events', 'auto');
        await expect(header).toHaveAttribute('tabindex', '0');
        await expect(panel).toHaveCSS('opacity', '1');
        await expect(pill(page, 'select-red-side', 'left')).toBeEnabled();
        await expect(strongSlider(page)).toBeEnabled();
        await expect(page.locator('#btn-fusion-test')).toBeEnabled();
        await expect(content).toBeHidden();

        await page.click('#accordion-header-4');
        await expect(content).toBeVisible();

        // Turning 3D off inside the open group dims the panel but keeps the header:
        // the preset is `custom`, which the reference never locks.
        await pill(page, 'select-anaglyph', 'false').click();
        await expect(pill(page, 'select-anaglyph', 'false')).toHaveClass(/active/);
        await expect(panel).toHaveCSS('opacity', '0.4');
        await expect(strongSlider(page)).toBeDisabled();
        await expect(page.locator('#btn-fusion-test')).toBeDisabled();
        await expect(header).toHaveCSS('opacity', '1');
        await expect(content).toBeVisible();
    });

    test('closes the sheet and the L/R test while a range slider has focus', async ({ page }) => {
        // `main:controls.ts` handles Escape before the text guard and only guards real
        // text fields, so a focused slider must not swallow the key.
        await enterBinocular(page);
        await page.click('#accordion-header-4');
        await expect(strongSlider(page)).toBeVisible();
        await strongSlider(page).focus();
        await expect(strongSlider(page)).toBeFocused();

        await page.keyboard.press('Escape');
        await expect(page.locator('#settings-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#settings-modal')).toBeHidden();
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'false');

        await enterBinocular(page);
        await page.click('#accordion-header-4');
        await page.click('#btn-fusion-test');
        await expect(page.locator('#settings-modal')).toHaveClass(/calibration-mode/);
        await page.locator('#slider-left-r').focus();
        await expect(page.locator('#slider-left-r')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.locator('#settings-modal')).not.toHaveClass(/calibration-mode/);
        await expect(page.locator('#settings-modal')).toBeVisible();
    });

    test('restores the sheet scroll position after the L/R test', async ({ page }) => {
        await enterBinocular(page);
        await page.click('#accordion-header-4');
        await page.waitForTimeout(400); // the auto-scroll after opening settles

        const body = page.locator('#settings-modal .modal-scroll-body');
        await body.evaluate((element) => {
            element.scrollTop = 260;
        });
        const saved = await body.evaluate((element) => element.scrollTop);
        expect(saved).toBeGreaterThan(100);

        // Click without Playwright's scroll-into-view, like the parity harness does.
        await page.evaluate(() => (document.getElementById('btn-fusion-test') as HTMLElement).click());
        await expect(page.locator('#settings-modal')).toHaveClass(/calibration-mode/);
        expect(await body.evaluate((element) => element.scrollTop)).toBe(0);

        await page.keyboard.press('Escape');
        await expect(page.locator('#settings-modal')).not.toHaveClass(/calibration-mode/);
        await expect
            .poll(() => body.evaluate((element) => element.scrollTop))
            .toBeGreaterThanOrEqual(saved - 2);
        const restored = await body.evaluate((element) => element.scrollTop);
        expect(Math.abs(restored - saved)).toBeLessThanOrEqual(2);
    });

    test('floors the Gabor colour channels at 127 and lifts the floor in synoptophore', async ({ page }) => {
        await enterBinocular(page);
        await page.click('#accordion-header-4');

        const red = page.locator('#slider-left-r');
        const redLabel = page.locator('#val-calib-r');
        await expect(red).toHaveAttribute('min', '127');

        // A stored or dragged value below the midpoint is pulled up to the floor.
        await red.evaluate((element) => {
            const input = element as HTMLInputElement;
            input.value = '120';
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await expect(red).toHaveValue('127');
        await expect(redLabel).toHaveText('0');
        await nudge(page, 'slider-left-r', -1).click();
        await expect(red).toHaveValue('127');

        // Synoptophore keeps the full clinical range.
        await page.click('#settings-tab-synop');
        await expect(red).toHaveAttribute('min', '0');
        await red.evaluate((element) => {
            const input = element as HTMLInputElement;
            input.value = '1';
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await expect(red).toHaveValue('1');
        await expect(redLabel).toHaveText('-126');
        await nudge(page, 'slider-left-r', -1).click();
        await expect(red).toHaveValue('0');
        await expect(redLabel).toHaveText('-127');

        // Returning to a non-synoptophore module restores the floor for the Gabor fields.
        await page.click('#settings-tab-rds');
        await expect(red).toHaveAttribute('min', '127');
        await expect(red).toHaveValue('127');
    });

    test('raises persisted channels below the floor when the sheet opens', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { mode: 'gabor', lang: 'en', muted: false },
                    hardware: { anaglyph: true, calibrators: { r: 100, g: 90, b: 80 } },
                }),
            );
        });
        await page.goto('/');
        await openSheet(page);

        await expect(page.locator('#slider-left-r')).toHaveValue('127');
        await expect(page.locator('#slider-right-g')).toHaveValue('127');
        await expect(page.locator('#slider-right-b')).toHaveValue('127');
        await expect(page.locator('#val-calib-r')).toHaveText('0');
        await expect(page.locator('#val-calib-g')).toHaveText('0');
        await expect(page.locator('#val-calib-b')).toHaveText('0');

        await expect
            .poll(() =>
                page.evaluate(
                    () =>
                        (JSON.parse(localStorage.getItem('gnf.settings.v2') ?? '{}') as {
                            hardware?: { calibrators?: { r: number; g: number; b: number } };
                        }).hardware?.calibrators,
                ),
            )
            .toEqual({ r: 127, g: 127, b: 127 });
    });
});
