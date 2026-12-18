import { test, expect } from '@playwright/test';

/**
 * Acceptance: the reactive shell drives a Gabor trial from the machine, refuses
 * illegal pauses and never leaves the player without a next stimulus.
 *
 * The assertions read the legacy observables of the restored frame (`#btn-start`
 * text and classes, `#container` data attributes, scoreline) instead of the retired
 * test hooks of the redesigned shell.
 */
test.describe('reactive Gabor shell', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'WebGL shader verification runs on Chromium');

    const container = (page: import('@playwright/test').Page) => page.locator('#container');
    const start = (page: import('@playwright/test').Page) => page.locator('#btn-start');

    /**
     * The reference build pulses the idle trigger (`start-pulse`), so Playwright's
     * "element is stable" check would wait forever on the first press.
     */
    const clickStart = (page: import('@playwright/test').Page) => start(page).click({ force: true });

    test('reveals the stimulus, accepts an answer and advances', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await page.goto('/');

        await expect(container(page)).toHaveAttribute('data-app-mode', 'gabor');
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'true');
        await expect(container(page)).toHaveAttribute('data-cross-state', 'hidden');
        await expect(start(page)).toHaveText(/Start/);
        await expect(start(page)).toBeEnabled();
        await expect(start(page)).toHaveClass(/start-pulse/);

        await clickStart(page);

        // The stimulus is on screen: the curtain melts and the pause is refused.
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'false', { timeout: 2000 });
        await expect(page.locator('#btn-pause')).toBeDisabled();

        // The flash ended and the player is asked for a direction.
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });
        await expect(start(page)).toBeEnabled();

        await page.click('#btn-left');
        await expect(page.locator('#score-text')).toContainText('Total: 1');

        // Feedback, then the 900 ms auto-advance opens the next trial.
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 6000 });
        await expect(page.locator('#score-text')).toContainText('Total: 1');

        expect(errors).toEqual([]);
    });

    test('re-flashes the same trial without changing the score', async ({ page }) => {
        await page.goto('/');

        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });

        await clickStart(page);
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'false', { timeout: 2000 });
        await expect(page.locator('#score-text')).toContainText('Total: 0');
    });

    test('draws the fixation cross as one vector glyph with a fixed pixel core', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    gabor: { preset: 'custom', static: true, flicker: false, autoAdvance: false, startLevel: 5 },
                })
            );
        });
        await page.goto('/');
        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });

        const cross = await page.evaluate(() => {
            const root = document.getElementById('cross')!;
            const glyph = root.querySelector('.cross-glyph')!;
            const halo = root.querySelector('.cross-glyph__halo')!;
            const core = root.querySelector('.cross-glyph__core')!;
            const coreStyle = getComputedStyle(core);
            const haloStyle = getComputedStyle(halo);
            const d = core.getAttribute('d')!;
            return {
                svg: glyph.tagName.toLowerCase(),
                oldLines: root.querySelectorAll('.cross-line-h, .cross-line-v').length,
                viewBox: glyph.getAttribute('viewBox'),
                paths: root.querySelectorAll('.cross-glyph path').length,
                coreStroke: coreStyle.strokeWidth,
                haloStroke: haloStyle.strokeWidth,
                coreEffect: coreStyle.vectorEffect,
                haloEffect: haloStyle.vectorEffect,
                sameArms: halo.getAttribute('d') === d,
                hasBothAxes: /M12 [\d.]+V[\d.]+/.test(d) && /M[\d.]+ 12H[\d.]+/.test(d),
                coreCap: coreStyle.strokeLinecap,
            };
        });

        expect(cross.svg).toBe('svg');
        expect(cross.oldLines).toBe(0);
        expect(cross.paths).toBe(2);
        expect(cross.viewBox).toBe('0 0 24 24');
        expect(cross.sameArms).toBe(true);
        expect(cross.hasBothAxes).toBe(true);
        expect(cross.coreStroke).toBe('2.4px');
        expect(cross.haloStroke).toBe('4.8px');
        expect(cross.coreEffect).toBe('non-scaling-stroke');
        expect(cross.haloEffect).toBe('non-scaling-stroke');
        expect(cross.coreCap).toBe('round');
    });

    test('refuses a re-flash on a persistent static patch from the arena and keyboard', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    gabor: {
                        preset: 'custom',
                        static: true,
                        flicker: false,
                        autoAdvance: false,
                        crowding: { enabled: false, dynamic: false },
                    },
                })
            );
        });
        await page.goto('/');

        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });
        await expect(start(page)).toBeDisabled();
        // The Re-Flash trigger is disabled on a persistent patch: a tap on the arena
        // must not restart the cue or briefly put "Flash in Progress" on the button.
        const box = await container(page).boundingBox();
        expect(box).not.toBeNull();
        await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
        await expect(container(page)).not.toHaveClass(/cueing/);
        await page.keyboard.press('Space');
        await page.keyboard.press('Enter');
        await expect(start(page)).toHaveText(/Re-Flash/);
        await expect(start(page)).toBeDisabled();
        await expect(container(page)).not.toHaveClass(/cueing/);
        await expect(page.locator('#score-text')).toContainText('Total: 0');
    });

    test('keeps the fusion-lock frame the same thickness through the flicker loop', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({ version: 2, gabor: { preset: 'flicker' } })
            );
        });
        await page.goto('/');

        // The idle frame is one clean stroke over the overlay.
        const edgeProfile = (): Promise<number[]> =>
            page.evaluate(() => {
                const overlay = document.getElementById('overlayCanvas') as HTMLCanvasElement;
                const ctx = overlay.getContext('2d')!;
                const y = Math.floor(overlay.height / 2);
                const x0 = Math.floor(overlay.width * 0.02);
                const row: number[] = [];
                for (let x = x0; x < x0 + 12; x += 1) row.push(ctx.getImageData(x, y, 1, 1).data[3]);
                return row;
            });
        const idle = await edgeProfile();
        expect(Math.max(...idle)).toBeGreaterThan(200);

        // The 10 Hz loop repaints the patch and its lock frame every tick. Re-stroking
        // an uncleared overlay filled in the anti-aliased edges and fattened the frame.
        await clickStart(page);
        await page.waitForTimeout(600);
        const live = await edgeProfile();
        expect(Math.max(...live)).toBeGreaterThan(200);
        for (let i = 0; i < idle.length; i += 1) {
            expect(Math.abs(live[i] - idle[i])).toBeLessThanOrEqual(2);
        }
    });

    test('keeps the 10 Hz flicker running while the persistent patch stays after the answer', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({ version: 2, system: { lang: 'en' }, gabor: { preset: 'flicker' } }),
            );
        });
        await page.goto('/');

        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });

        const box = await container(page).boundingBox();
        expect(box).not.toBeNull();
        // Hide the DOM feedback tint so the clip reads the Gabor canvas alone; keep
        // the clip away from the fixation cross.
        await page.addStyleTag({ content: '#flash-overlay { visibility: hidden; }' });
        const clip = {
            x: Math.round(box!.x + box!.width * 0.28),
            y: Math.round(box!.y + box!.height * 0.28),
            width: 72,
            height: 72,
        };

        await page.evaluate(() => (document.getElementById('btn-left') as HTMLElement).click());
        await expect(start(page)).toHaveText(/Flash in Progress/);

        // The answer's feedback pulse is over by 400 ms; the persistent patch still
        // owns the arena through auto-advance, so the loop must keep oscillating.
        await page.waitForTimeout(420);
        const frames: string[] = [];
        for (let index = 0; index < 4; index += 1) {
            frames.push((await page.screenshot({ clip })).toString('base64'));
            await page.waitForTimeout(30);
        }
        expect(new Set(frames).size).toBeGreaterThan(1);

        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 4000 });
    });

    test('pauses and resumes while awaiting an answer', async ({ page }) => {
        await page.goto('/');

        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });

        await page.keyboard.press('p');
        await expect(container(page)).toHaveAttribute('data-paused', 'true');
        await expect(container(page)).toHaveClass(/paused-state/);
        await expect(page.locator('#pause-watermark')).toHaveClass(/active/);
        await expect(page.locator('#btn-left')).toBeDisabled();

        await page.keyboard.press('p');
        await expect(container(page)).toHaveAttribute('data-paused', 'false');
        await expect(page.locator('#btn-left')).toBeEnabled();
    });

    test('completes the session at the trial limit and resets', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({ version: 2, gabor: { sessionLimit: 1 } }));
        });
        await page.goto('/');

        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });
        await page.click('#btn-left');

        // Victory state: the top bar locks and the trigger becomes the reset.
        await expect(start(page)).toHaveClass(/victory-pulse/, { timeout: 3000 });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'true');
        await expect(page.locator('#top-bar')).toHaveClass(/locked-state/);
        await expect(start(page)).toHaveText(/Reset Session/);

        // `main:src/controller/gabor.ts`: the silver award dialog closes the run.
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('#custom-alert-title')).toContainText('Session Complete');
        await expect(page.locator('#custom-alert-text')).toContainText('You completed 1 attempts');
        await page.click('#btn-close-custom-alert');
        await expect(page.locator('#custom-alert-modal')).not.toHaveClass(/modal-open/);

        await clickStart(page);
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await expect(start(page)).toHaveClass(/start-pulse/);
        await expect(start(page)).toHaveText(/Start/);
    });

    test('leaves Space and Enter to the focused HUD button', async ({ page }) => {
        await page.goto('/');
        await expect(start(page)).toHaveText(/Start/);

        // `main:controls.ts` lets the browser activate a focused button. Enter on the
        // settings trigger opens the sheet instead of starting a trial behind it.
        await page.focus('#btn-settings');
        await page.keyboard.press('Enter');
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('#score-text')).toContainText('Total: 0');
        await expect(page.locator('#container')).toHaveAttribute('data-curtain-active', 'true');

        await page.keyboard.press('Escape');
        await expect(page.locator('#settings-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#btn-settings')).toBeFocused();

        // Space on the mute trigger toggles the sound and does nothing else.
        const muted = () =>
            page.evaluate(() => {
                const raw = localStorage.getItem('gnf.settings.v2');
                return raw ? (JSON.parse(raw) as { system: { muted: boolean } }).system.muted : null;
            });
        const before = await muted();
        await page.focus('#btn-mute');
        await page.keyboard.press(' ');
        await expect.poll(muted).toBe(!before);
        await expect(start(page)).toHaveText(/Start/);
        await expect(page.locator('#score-text')).toContainText('Total: 0');
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'true');
    });
});
