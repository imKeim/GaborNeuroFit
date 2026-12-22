import { test, expect, type Page } from '@playwright/test';

/**
 * Acceptance for the 20.12.2026 feedback wave:
 * - alert titles keep their semantic colour while the modal fades out;
 * - a click on the finished arena field resets the block to its idle start screen,
 *   and the next click starts the first trial (ADR-0027).
 * The synoptophore flicker phase is pinned deterministically in the unit tests
 * `synop-machine.test.ts` and `synop-loop.test.ts`.
 */
test.describe('feedback wave: dialogs and finished arena', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'clock checks run on Chromium');

    const container = (page: Page) => page.locator('#container');
    const start = (page: Page) => page.locator('#btn-start');

    test('keeps the alert header colour through the fade-out', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({ version: 2, system: { lang: 'en' }, gabor: { timerLimitMinutes: 1 } }),
            );
        });
        await page.goto('/');

        await page.click('#btn-timer-toggle');
        await page.clock.fastForward(61_000);
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);

        const title = page.locator('#custom-alert-title');
        const openColor = await title.evaluate((element) => getComputedStyle(element).color);
        expect(openColor).toBe('rgb(90, 167, 255)');

        await page.click('#btn-close-custom-alert');
        await page.clock.runFor(60);
        expect(await title.evaluate((element) => getComputedStyle(element).color)).toBe(openColor);
        await page.clock.runFor(300);
        expect(await title.evaluate((element) => getComputedStyle(element).color)).toBe(openColor);
    });

    test('Gabor: the first field click resets the block, the second starts a flash', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { lang: 'en' },
                    gabor: { sessionLimit: 1, autoAdvance: false },
                }),
            );
        });
        await page.goto('/?mode=gabor');

        await page.click('#btn-start', { force: true });
        await page.clock.runFor(700);
        await page.click('#btn-left');
        await page.clock.runFor(400);
        await expect(container(page)).toHaveAttribute('data-session-completed', 'true');
        await expect(container(page)).toHaveCSS('cursor', 'pointer');
        await page.clock.runFor(1000);
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
        await page.click('#btn-close-custom-alert');
        await page.clock.runFor(400);

        await page.locator('#container').click({ position: { x: 20, y: 20 } });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await expect(start(page)).toHaveText(/Start Flash/);
        await expect(page.locator('#score-text')).toContainText('Total: 0');
        await page.clock.runFor(1500);
        await expect(start(page)).toHaveText(/Start Flash/);

        await page.locator('#container').click({ position: { x: 20, y: 20 } });
        await page.clock.runFor(1500);
        await expect(start(page)).toHaveText(/Re-Flash/);
    });

    test('RDS: the first field click resets the block, the second starts a stereogram', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { lang: 'en' },
                    rds: { sessionLimit: 1, autoAdvance: false },
                }),
            );
        });
        await page.goto('/?mode=rds');

        await page.click('#btn-start', { force: true });
        await page.clock.runFor(300);
        await page.click('#btn-left');
        await page.clock.runFor(400);
        await expect(container(page)).toHaveAttribute('data-session-completed', 'true');
        await expect(container(page)).toHaveCSS('cursor', 'pointer');
        await page.clock.runFor(1000);
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
        await page.click('#btn-close-custom-alert');
        await page.clock.runFor(400);

        await page.locator('#container').click({ position: { x: 20, y: 20 } });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await expect(start(page)).toHaveText(/Start Stereogram/);
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'true');
        await page.clock.runFor(300);
        await expect(start(page)).toHaveText(/Start Stereogram/);

        await page.locator('#container').click({ position: { x: 20, y: 20 } });
        await page.clock.runFor(300);
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'false');
        await expect(start(page)).toHaveText(/Stereogram in Progress/);
        await expect(page.locator('#score-text')).toContainText('Total: 0');
    });

    test('synoptophore: the first field click resets the won block, the second starts alignment', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { lang: 'en' },
                    gabor: { autoAdvance: false },
                    synop: { pullSpeed: 1000 },
                }),
            );
        });
        await page.goto('/?mode=synoptophore');

        await page.click('#btn-start', { force: true });
        await expect(start(page)).toHaveText(/Lock Fusion/);
        for (let step = 0; step < 3; step += 1) await page.keyboard.press('ArrowRight');
        await page.click('#btn-start', { force: true });
        await page.clock.runFor(3100);
        await expect(container(page)).toHaveAttribute('data-session-completed', 'true');
        await expect(container(page)).toHaveCSS('cursor', 'pointer');

        await page.locator('#container').click({ position: { x: 20, y: 20 } });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await expect(container(page)).toHaveAttribute('data-synop-state', 'idle');
        await expect(start(page)).toHaveText(/Start Alignment/);

        await page.locator('#container').click({ position: { x: 20, y: 20 } });
        await expect(container(page)).toHaveAttribute('data-synop-state', 'align');
        await expect(start(page)).toHaveText(/Lock Fusion/);
    });

    for (const lazyEyeSide of ['left', 'right'] as const) {
        test(`synoptophore: overlapping grids stay clean with the weak eye on ${lazyEyeSide}`, async ({ page }) => {
            await page.addInitScript((side: 'left' | 'right') => {
                localStorage.setItem(
                    'gnf.settings.v2',
                    JSON.stringify({
                        version: 2,
                        system: { lang: 'en' },
                        hardware: { redEyeSide: 'left', lazyEyeSide: side },
                        synop: {
                            lazyGrid: true,
                            strongGrid: true,
                            flicker: false,
                            targetType: 'ring-dot',
                        },
                    }),
                );
            }, lazyEyeSide);
            await page.goto('/?mode=synoptophore');
            await page.click('#btn-start', { force: true });
            await expect(start(page)).toHaveText(/Lock Fusion/);

            const grid = await page.evaluate((side: 'left' | 'right') => {
                const canvas = document.getElementById('overlayCanvas') as HTMLCanvasElement;
                const ctx = canvas.getContext('2d')!;
                const { width: w, height: h } = canvas;
                const scale = w / 256;
                const data = ctx.getImageData(0, 0, w, h).data;
                let weakPixels = 0;
                let contaminated = 0;
                let maxStrongChannel = 127;
                for (let y = 0; y < h; y += 1) {
                    for (let x = 0; x < w; x += 1) {
                        const ix = (y * w + x) * 4;
                        const r = data[ix];
                        const g = data[ix + 1];
                        const b = data[ix + 2];
                        const a = data[ix + 3];
                        if (a === 0) continue;
                        if (Math.hypot(x / scale - 128, y / scale - 128) < 78) continue;
                        const af = a / 255;
                        const cr = r * af + 127 * (1 - af);
                        const cg = g * af + 127 * (1 - af);
                        const cb = b * af + 127 * (1 - af);
                        // Any pixel visibly tinted by the weak-eye grid is checked for
                        // the strong channel bleeding through the anti-aliased fringe.
                        const isWeak = side === 'left' ? cr > 128 && cr > cg + 2 : cg > 128 && cg > cr + 2;
                        if (!isWeak) continue;
                        weakPixels += 1;
                        const strongLeak = side === 'left' ? Math.max(cg, cb) : cr;
                        if (strongLeak > 127.55) contaminated += 1;
                        maxStrongChannel = Math.max(maxStrongChannel, strongLeak);
                    }
                }
                return { weakPixels, contaminated, maxStrongChannel };
            }, lazyEyeSide);

            expect(grid.weakPixels).toBeGreaterThan(500);
            expect(grid.contaminated, `strong channel visible at max ${grid.maxStrongChannel}`).toBe(0);
        });
    }
});
