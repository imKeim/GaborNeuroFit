import { test, expect, type Page } from '@playwright/test';

/**
 * Task E acceptance: a settings change has to be visible on the arena at once.
 * `main:src/controller/settings.ts` called `onSyncCallback()` after every input and
 * `main:src/app.ts` repainted the arena with it, which is what makes the calibration
 * sliders usable: the patient or the clinician turns a channel and watches the L/R
 * card follow. Without the repaint the values only landed on the next redraw, so the
 * whole calibration flow was blind.
 *
 * Every assertion compares real pixels of the transparency layer, not the state.
 */
test.describe('reactive shell: calibration repaints the arena live', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    const openSheet = (page: Page) => page.click('#btn-settings');
    const preset = (page: Page, value: string) => page.locator(`#select-preset-mode .preset-card[data-value="${value}"]`);
    const strongSlider = (page: Page) => page.locator('#range-strong-attenuation');
    const nudge = (page: Page, target: string, dir: 1 | -1) =>
        page.locator(`.nudge-btn[data-nudge-target="${target}"][data-nudge-dir="${dir}"]`);

    /**
     * Pixels of the L/R card that carry ink, and how far the ink is from the 127 gray
     * median. The card paints the L target in `rgb(r, 127, 127)` and the R target in
     * `rgb(127, g, b)` over transparent black; the fusion-lock frame is neutral gray,
     * so it is skipped and only the letters contribute to `ink`.
     */
    const census = (page: Page): Promise<{ red: number; green: number; blue: number; ink: number }> =>
        page.evaluate(() => {
            const overlay = document.getElementById('overlayCanvas') as HTMLCanvasElement | null;
            const context = overlay?.getContext('2d');
            if (!overlay || !context) return { red: 0, green: 0, blue: 0, ink: 0 };
            const data = context.getImageData(0, 0, overlay.width, overlay.height).data;
            let red = 0;
            let green = 0;
            let blue = 0;
            let ink = 0;
            for (let index = 0; index < data.length; index += 4) {
                if (data[index + 3] === 0) continue;
                const r = data[index];
                const g = data[index + 1];
                const b = data[index + 2];
                if (r - Math.max(g, b) > 30) red += 1;
                if (g - Math.max(r, b) > 30) green += 1;
                if (b - Math.max(r, g) > 30) blue += 1;
                if (Math.max(r, g, b) - Math.min(r, g, b) > 8) {
                    ink += Math.abs(r - 127) + Math.abs(g - 127) + Math.abs(b - 127);
                }
            }
            return { red, green, blue, ink };
        });

    /** Writes a range control the way a drag does: value + bubbling `input`. */
    const setRange = async (page: Page, selector: string, value: number): Promise<void> => {
        await page.locator(selector).evaluate((element, next) => {
            const input = element as HTMLInputElement;
            input.value = String(next);
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }, value);
    };

    /** The L/R test open on the live arena, binocular preset, reference viewport. */
    const openFusionTest = async (page: Page): Promise<void> => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/');
        await openSheet(page);
        await preset(page, 'binocular').click();
        await expect(preset(page, 'binocular')).toHaveClass(/active/);
        await page.click('#accordion-header-4');
        await page.click('#btn-fusion-test');
        await expect(page.locator('#settings-modal')).toHaveClass(/calibration-mode/);
        await expect(page.locator('#slider-left-r')).toBeVisible();
    };

    test('drops the red ink of the L target while the slider moves', async ({ page }) => {
        await openFusionTest(page);

        const before = await census(page);
        expect(before.red).toBeGreaterThan(300);

        // The Gabor floor pulls anything below 127 up to neutral gray.
        await setRange(page, '#slider-left-r', 20);
        await expect(page.locator('#slider-left-r')).toHaveValue('127');

        // No reopen, no second click: the card itself has to follow the input.
        await expect.poll(async () => (await census(page)).red).toBe(0);
        const after = await census(page);
        expect(after.red).toBe(0);
        // The other eye is untouched — only the red channel moved.
        expect(after.blue).toBe(before.blue);
        expect(after.ink).toBeLessThan(before.ink);
    });

    test('fades the strong eye on the card when the balancer moves', async ({ page }) => {
        await openFusionTest(page);

        const before = await census(page);
        expect(before.ink).toBeGreaterThan(0);

        await setRange(page, '#range-strong-attenuation', 10);
        await expect(strongSlider(page)).toHaveValue('10');
        await expect(page.locator('#val-strong-attenuation')).toHaveText('10%');

        // The attenuated channel is now much closer to the 127 gray median.
        await expect.poll(async () => (await census(page)).ink).toBeLessThan(before.ink);
        const after = await census(page);
        expect(after.ink).toBeLessThan(before.ink * 0.9);
    });

    test('repaints the card on a nudge press', async ({ page }) => {
        await openFusionTest(page);

        // Full contrast on the strong eye and the blue channel off the rail, so one
        // nudge step is a visible change: at the default 30 % attenuation a single
        // step of the blue channel rounds to the same value.
        await setRange(page, '#range-strong-attenuation', 100);
        await setRange(page, '#slider-right-b', 140);
        await expect(strongSlider(page)).toHaveValue('100');
        await expect(page.locator('#slider-right-b')).toHaveValue('140');

        const before = await census(page);
        expect(before.ink).toBeGreaterThan(0);

        await nudge(page, 'slider-right-b', -1).click();
        await expect(page.locator('#slider-right-b')).toHaveValue('139');

        // One press, one step, one repaint — the blue target is dimmer at once.
        await expect.poll(async () => (await census(page)).ink).toBeLessThan(before.ink);
        const after = await census(page);
        expect(before.ink - after.ink).toBeGreaterThan(20);
    });
});
