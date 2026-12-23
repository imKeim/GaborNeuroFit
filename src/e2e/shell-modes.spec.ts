import { test, expect } from '@playwright/test';

/**
 * Acceptance: stereopsis and vergence run on their own machines, the synoptophore
 * arena is actually painted, and locking at the geometric center is refused instead
 * of silently accepted.
 *
 * The assertions read the restored legacy frame (`#container` data attributes,
 * `#btn-start` text, the badge row) instead of the retired hooks of the redesigned
 * shell.
 */
test.describe('reactive shell: stereopsis and vergence', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'WebGL canvas verification runs on Chromium');

    const container = (page: import('@playwright/test').Page) => page.locator('#container');
    const start = (page: import('@playwright/test').Page) => page.locator('#btn-start');

    /**
     * The reference build pulses the idle trigger (`start-pulse`), so Playwright's
     * "element is stable" check would wait forever on the first press.
     */
    const clickStart = (page: import('@playwright/test').Page) => start(page).click({ force: true });

    const paintedPixels = (page: import('@playwright/test').Page): Promise<number> =>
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

    test('starts, answers and advances a stereogram', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        // Auto-advance is on by default, which keeps the stereogram running after an
        // answer (feedback -> advancing -> cueing), so the primary button would never
        // return to its idle wording. Turning it off is what makes the "Next
        // Stereogram" half of the button matrix observable.
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({ version: 2, rds: { autoAdvance: false } }));
        });

        await page.goto('/?mode=rds');

        await expect(container(page)).toHaveAttribute('data-app-mode', 'rds');
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'true');
        await expect(start(page)).toHaveText(/Start Stereogram/);

        await clickStart(page);
        await expect(start(page)).toBeDisabled();
        // The primary button reports the live trial instead of re-offering a start;
        // the cue (180 ms) and awaiting phases both read as "in progress".
        await expect(start(page)).toHaveText(/Stereogram in Progress/, { timeout: 3000 });
        // The permanent cross turns into a white halo only once the stereogram is
        // on screen and waiting for the answer.
        await expect(container(page)).toHaveAttribute('data-cross-state', 'white-halo', { timeout: 3000 });
        expect(await paintedPixels(page)).toBeGreaterThan(10000);

        await page.click('#btn-left');
        await expect(page.locator('#score-text')).toContainText('Total: 1');
        await expect(start(page)).toHaveText(/Next Stereogram/, { timeout: 6000 });

        expect(errors).toEqual([]);
    });

    test('holds the top-bar lock past the cue while the new stereogram settles', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({ version: 2, rds: { autoAdvance: false } }));
        });
        await page.goto('/?mode=rds');
        await page.clock.runFor(600);

        await clickStart(page);
        await expect(page.locator('#btn-pause')).toBeDisabled();
        // The cue ends at 180 ms and the new dot field is already on screen; the
        // 300 ms gray fade must still be allowed to finish (Gabor level-1 lock = 420 ms).
        await page.clock.runFor(190);
        await expect(container(page)).toHaveAttribute('data-cross-state', 'white-halo');
        await expect(page.locator('#btn-pause')).toBeDisabled();
        await expect(page.locator('#btn-settings')).toBeDisabled();
        await page.clock.runFor(300);
        await expect(page.locator('#btn-pause')).toBeEnabled();
        await expect(page.locator('#btn-settings')).toBeEnabled();
    });

    test('keeps the resting stereogram visible between manual trials', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        // Auto-advance off is what leaves the block in `idle` between answers: the
        // trial is over, the patient is asked to start the next one by hand.
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({ version: 2, rds: { autoAdvance: false } }));
        });

        await page.goto('/?mode=rds');

        // Nothing has been answered yet, so the shutter is still up.
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'true');

        await clickStart(page);
        await expect(container(page)).toHaveAttribute('data-cross-state', 'white-halo', { timeout: 3000 });
        expect(await paintedPixels(page)).toBeGreaterThan(10000);

        await page.click('#btn-left');
        // The button only offers the next stereogram once the 300 ms feedback has
        // elapsed and the machine has returned to idle.
        await expect(start(page)).toHaveText(/Next Stereogram/, { timeout: 6000 });

        // The inter-trial resting frame is the static dot field, not the grey shutter.
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'false', { timeout: 2000 });
        expect(await paintedPixels(page)).toBeGreaterThan(10000);

        // One static frame, no hidden RAF loop behind the resting field.
        const snapshot = (): Promise<string> =>
            page.evaluate(() => (document.getElementById('overlayCanvas') as HTMLCanvasElement).toDataURL());
        const first = await snapshot();
        await page.waitForTimeout(300);
        expect(await snapshot()).toBe(first);

        expect(errors).toEqual([]);
    });

    test('keeps the answered dot field and only melts the hidden shape', async ({ page }) => {
        // Frozen clock: the feedback beat (300 ms) and the dissolve (240 ms) are the
        // window in which the old build swapped in a second, unrelated dot field.
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({ version: 2, rds: { autoAdvance: false } }));
        });
        await page.goto('/?mode=rds');
        await page.clock.runFor(600);

        const snapshot = (): Promise<string> =>
            page.evaluate(() => (document.getElementById('overlayCanvas') as HTMLCanvasElement).toDataURL());

        await clickStart(page);
        await page.clock.runFor(220);
        await expect(container(page)).toHaveAttribute('data-cross-state', 'white-halo');
        const withShape = await snapshot();

        await page.click('#btn-left');
        // Dissolve finished, the 300 ms feedback has not: the shape is gone, the grid is not.
        await page.clock.runFor(260);
        const dissolved = await snapshot();
        expect(dissolved).not.toBe(withShape);

        // The idle frame is the very same picture: no reshuffle after the answer.
        await page.clock.runFor(100);
        expect(await snapshot()).toBe(dissolved);
        await page.clock.runFor(400);
        expect(await snapshot()).toBe(dissolved);
    });

    test('still covers the arena when the block completes', async ({ page }) => {
        // A one-trial block must end exactly as before: the dot field is replaced by
        // the shutter because the session is over, not resting.
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({ version: 2, rds: { autoAdvance: false, sessionLimit: 1 } })
            );
        });

        await page.goto('/?mode=rds');

        await clickStart(page);
        await expect(container(page)).toHaveAttribute('data-cross-state', 'white-halo', { timeout: 3000 });
        await page.click('#btn-left');

        await expect(start(page)).toHaveText(/Reset Session/, { timeout: 6000 });
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'true');
    });

    test('paints vergence targets, refuses a center lock and finishes with a slip', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await page.goto('/?mode=synoptophore');

        await expect(container(page)).toHaveAttribute('data-app-mode', 'synoptophore');
        // The synoptophore keeps the Gabor level on the container even though its own
        // engine has none, and it never invents the warning attribute: a session that
        // boots straight into it has no `data-warning-active` at all.
        await expect(container(page)).toHaveAttribute('data-level', '1');
        expect(await page.locator('#score-text').getAttribute('data-warning-active')).toBeNull();
        await expect(start(page)).toHaveText(/Start Alignment/);

        await clickStart(page);
        await expect(start(page)).toHaveText(/Lock Fusion/, { timeout: 3000 });
        await expect(page.locator('#btn-reset')).toBeVisible();
        await expect(page.locator('#btn-left')).toBeHidden();

        // Regression for the blank synoptophore arena observed before the refactor.
        expect(await paintedPixels(page)).toBeGreaterThan(1000);

        // Locking without a deviation must stay in alignment and raise the
        // anti-cheat warning on the scoreboard (`main:src/controller/synop.ts`).
        await clickStart(page);
        await expect(start(page)).toHaveText(/Lock Fusion/);
        await expect(page.locator('#score-text')).toHaveAttribute('data-warning-active', 'true');
        await expect(page.locator('#score-text')).toContainText(/shift the target/i);

        // A hover hint must not cancel the warning's own three-second timer.
        await page.hover('#btn-mute');
        await page.waitForTimeout(300);
        await expect(page.locator('#score-text')).toHaveAttribute('data-warning-active', 'true');

        // After 3 s the scoreboard returns to the deviation label.
        await expect(page.locator('#score-text')).toHaveAttribute('data-warning-active', 'false', { timeout: 5000 });
        await expect(page.locator('#score-text')).toContainText(/Deviation Angle/i);

        // The held movement keys own `s` inside the alignment: one tap nudges the
        // target down instead of opening the dashboard.
        await page.keyboard.press('s');
        await expect(page.locator('#badge-prism-y')).toContainText('+1px');
        await expect(page.locator('#stats-modal')).not.toHaveClass(/modal-open/);

        // A held arrow keeps moving the target: the immediate step plus several
        // 20 Hz ticks of a 550 ms hold. Parsing the number makes the check
        // independent of the tap above.
        const readPrismY = async (): Promise<number> => {
            const text = (await page.locator('#badge-prism-y').textContent()) ?? '';
            return Number(/Y: ([+-]?\d+)px/.exec(text)?.[1]);
        };

        const yBefore = await readPrismY();
        await page.keyboard.down('ArrowUp');
        await page.waitForTimeout(550);
        await page.keyboard.up('ArrowUp');
        const yHeld = await readPrismY();
        expect(yHeld).toBeLessThanOrEqual(-3);
        expect(yHeld).toBeLessThanOrEqual(yBefore - 3);

        // A key that never reports keyup must not walk the target forever.
        await page.waitForTimeout(300);
        const stopped = await page.locator('#badge-prism-y').textContent();
        await page.waitForTimeout(300);
        expect(await page.locator('#badge-prism-y').textContent()).toBe(stopped);

        for (let press = 0; press < 8; press += 1) await page.keyboard.press('ArrowRight');
        await expect(page.locator('#badge-prism-x')).toContainText('8');

        await clickStart(page);
        await expect(start(page)).toHaveText(/Slipped/, { timeout: 3000 });
        await expect(page.locator('#btn-pause')).toBeDisabled();

        await clickStart(page);
        await expect(start(page)).toHaveText(/Reset Session/, { timeout: 3000 });

        expect(errors).toEqual([]);
    });

    /**
     * The coordinate reset used to recompute its own enablement: the arrow stayed
     * bright through a pause while `resetTarget()` refused the move. It now follows
     * the HUD model, so the greyed state is exactly the answer the gate gives.
     */
    test('greys the coordinate reset through a pause and centres the target after it', async ({ page }) => {
        await page.goto('/?mode=synoptophore');
        await clickStart(page);
        await expect(start(page)).toHaveText(/Lock Fusion/, { timeout: 3000 });

        const reset = page.locator('#btn-reset');
        await expect(reset).toBeEnabled();

        for (let press = 0; press < 5; press += 1) await page.keyboard.press('ArrowRight');
        await expect(page.locator('#badge-prism-x')).toContainText('+5px');

        await page.click('#btn-pause');
        await expect(container(page)).toHaveAttribute('data-paused', 'true');
        await expect(reset).toBeDisabled();

        await page.click('#btn-pause');
        await expect(container(page)).toHaveAttribute('data-paused', 'false');
        await expect(reset).toBeEnabled();
        await reset.click();
        await expect(page.locator('#badge-prism-x')).toContainText('X: 0px');
    });
});
