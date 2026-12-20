import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';

import { observeHint } from './support/hints';

/** Every box the square check needs, read in one layout pass. */
const readArena = (page: Page) =>
    page.evaluate(() => {
        const box = (id: string) => {
            const element = document.getElementById(id);
            if (!element) return null;
            const rect = element.getBoundingClientRect();
            return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        };
        const canvas = (id: string) => {
            const element = document.getElementById(id) as HTMLCanvasElement | null;
            if (!element) return null;
            const rect = element.getBoundingClientRect();
            return {
                x: rect.x,
                y: rect.y,
                width: rect.width,
                height: rect.height,
                bitmapWidth: element.width,
                bitmapHeight: element.height,
            };
        };
        return {
            workspace: box('workspace'),
            container: box('container'),
            gabor: canvas('gaborCanvas'),
            overlay: canvas('overlayCanvas'),
            dpr: window.devicePixelRatio || 1,
        };
    });

/**
 * The stimulation field is a square bitmap stretched over the container box, so a
 * box that keeps the aspect of the workspace turns the Gabor circle, the stereogram
 * dots and the cross into ellipses. The container and both canvases must agree on
 * the square, both backing stores must be square, and the display scale must be
 * uniform: `rect / bitmap` on the two axes within 1 %.
 *
 * A viewport change rebuilds the bitmaps from the CSS box, so the buffer may lag one
 * event behind; the scale is judged only once it follows the box.
 */
const expectSquareArena = async (page: Page): Promise<void> => {
    await expect
        .poll(
            async () => {
                const arena = await readArena(page);
                if (!arena.overlay) return false;
                const expected = Math.min(1024, Math.max(1, Math.round(arena.overlay.width * arena.dpr)));
                return arena.overlay.bitmapWidth === expected;
            },
            { timeout: 5000 },
        )
        .toBe(true);

    const arena = await readArena(page);
    for (const [name, element] of [
        ['#container', arena.container],
        ['#gaborCanvas', arena.gabor],
        ['#overlayCanvas', arena.overlay],
    ] as const) {
        expect(element, `${name} is laid out`).not.toBeNull();
        expect(Math.abs(element!.width - element!.height), `${name} is square`).toBeLessThanOrEqual(1);
    }

    for (const [name, element] of [
        ['#gaborCanvas', arena.gabor],
        ['#overlayCanvas', arena.overlay],
    ] as const) {
        const canvas = element!;
        expect(canvas.bitmapWidth, `${name} backing store is square`).toBe(canvas.bitmapHeight);
        const scaleX = canvas.width / canvas.bitmapWidth;
        const scaleY = canvas.height / canvas.bitmapHeight;
        expect(Math.abs(scaleX - scaleY), `${name} scale is uniform`).toBeLessThanOrEqual(
            Math.max(scaleX, scaleY) * 0.01,
        );
    }
};

/**
 * Acceptance: onboarding hints, the portrait shield and a phone-sized layout that
 * keeps the arena and controls inside the viewport. The hints are a mode of the
 * status bar (`#mode-status-bar.hint-mode`), exactly like the reference build.
 */
test.describe('reactive shell: mobile viewport and hints', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: false });
    test.skip(({ browserName }) => browserName !== 'chromium', 'layout checks run on Chromium');

    /**
     * The reference build pulses the idle trigger (`start-pulse`), so Playwright's
     * "element is stable" check would wait forever on the first press.
     */
    const clickStart = (page: import('@playwright/test').Page) =>
        page.locator('#btn-start').click({ force: true });

    test('fits a phone portrait and blocks landscape', async ({ page }) => {
        await page.goto('/');

        await expect(page.locator('#app-wrapper')).toBeVisible();
        await expect(page.locator('#rotation-blocker')).toBeHidden();
        await expect(page.locator('#btn-start')).toBeVisible();

        await expectSquareArena(page);

        const arena = await page.locator('#container').boundingBox();
        expect(arena).not.toBeNull();
        expect(arena!.y + arena!.height).toBeLessThan(844);

        await page.setViewportSize({ width: 844, height: 390 });
        await expect(page.locator('#rotation-blocker')).toBeVisible();
        await expect(page.locator('#rotation-text')).not.toBeEmpty();
        await expect(page.locator('#app-wrapper')).toBeHidden();

        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.locator('#rotation-blocker')).toBeHidden();
    });

    test('keeps the field square at the 360×800 phone the owner reported', async ({ page }) => {
        // The old rules let the field take the aspect of the workspace here
        // (312 × 380), so the square bitmap was stretched 22 % vertically.
        await page.setViewportSize({ width: 360, height: 800 });
        await page.goto('/');
        await expect(page.locator('#container')).toBeVisible();

        await expectSquareArena(page);

        const arena = await readArena(page);
        expect(arena.container!.y + arena.container!.height).toBeLessThan(800);
    });

    test('shows an onboarding hint on action and on hover, then hides it', async ({ page }) => {
        await page.goto('/');
        const bar = page.locator('#mode-status-bar');
        const hint = page.locator('#status-hint');

        await expect(bar).not.toHaveClass(/hint-mode/);

        // Watch from before the click: a cold server can spend more than the 1.2 s
        // hint budget inside `click()` itself, so the observer proves the hint
        // appeared even when its window closed before the click returned.
        const observed = observeHint(page);
        await clickStart(page);
        expect(await observed).toMatch(/Start/i);

        // 1.2 s gameplay budget: the status bar returns to mode/speed.
        await expect(bar).not.toHaveClass(/hint-mode/, { timeout: 5000 });
        await expect(hint).toBeEmpty();

        await page.hover('#btn-mute');
        await expect(bar).toHaveClass(/hint-mode/);
        await expect(hint).not.toBeEmpty();
    });
});

test.describe('reactive shell: narrow arena halo', () => {
    test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false });
    test.skip(({ browserName }) => browserName !== 'chromium', 'layout checks run on Chromium');

    /**
     * The halo is drawn by `#workspace::before`, outside the field. On a narrow phone
     * the field previously filled the workspace minus 8 px while the halo added 12 px,
     * so its painted ring bled past the header and dock panels. The check reads real
     * pixels, not only CSS boxes: the bright ring used to land on a fractional device
     * pixel through the centred transform and anti-alias one pixel outside the panels.
     */
    test('keeps the halo painted flush with the header and dock in all modes', async ({ page }) => {
        for (const mode of ['gabor', 'rds', 'synoptophore'] as const) {
            await page.goto(`/?mode=${mode}`);
            await page.evaluate(() => document.fonts.ready.then(() => true));
            await page.locator('#workspace').evaluate((element) => element.classList.add('halo-active'));
            // Let the 60 ms halo opacity transition finish so the ring is painted.
            await page.waitForTimeout(140);

            const geometry = await page.evaluate(() => {
                const rect = (selector: string) => {
                    const box = document.querySelector(selector)!.getBoundingClientRect();
                    return { left: box.left, right: box.right, width: box.width, top: box.top, bottom: box.bottom };
                };
                return {
                    topBar: rect('#top-bar'),
                    scoreBoard: rect('#score-board'),
                    bottomDock: rect('#bottom-dock'),
                    container: rect('#container'),
                    workspace: rect('#workspace'),
                };
            });

            expect(Math.abs(geometry.topBar.left - geometry.scoreBoard.left), `${mode} header aligns with score`).toBeLessThanOrEqual(0.05);
            expect(Math.abs(geometry.scoreBoard.width - geometry.bottomDock.width), `${mode} dock aligns with score`).toBeLessThanOrEqual(0.05);
            expect(geometry.container.width, `${mode} field shrinks for the halo`).toBeLessThan(geometry.scoreBoard.width);

            const shot = await page.screenshot();
            const { data, info } = await sharp(shot).raw().toBuffer({ resolveWithObject: true });
            const { width, height, channels } = info;
            const pixel = (x: number, y: number) => {
                const offset = (y * width + x) * channels;
                return [data[offset], data[offset + 1], data[offset + 2]] as const;
            };
            const rowBounds = (cssY: number, test: (rgb: readonly number[]) => boolean): [number, number] => {
                const y = Math.max(0, Math.min(height - 1, Math.round(cssY * 2)));
                let left = -1;
                let right = -1;
                for (let x = 0; x < width; x += 1) {
                    if (!test(pixel(x, y))) continue;
                    if (left === -1) left = x;
                    right = x;
                }
                return [left, right];
            };
            const darkPanel = (rgb: readonly number[]) => rgb[0] < 80 && rgb[1] < 100;
            const coloredRing = (rgb: readonly number[]) => Math.max(...rgb) - Math.min(...rgb) > 6;

            const panel = rowBounds((geometry.topBar.top + geometry.topBar.bottom) / 2, darkPanel);
            const score = rowBounds((geometry.scoreBoard.top + geometry.scoreBoard.bottom) / 2, darkPanel);
            const haloY = Math.round(((geometry.workspace.top + geometry.workspace.bottom) / 2) * 2);
            const halo = rowBounds((geometry.workspace.top + geometry.workspace.bottom) / 2, coloredRing);

            expect(panel[0], `${mode} header left edge found`).toBeGreaterThan(-1);
            expect(halo[0], `${mode} halo left edge found`).toBeGreaterThan(-1);
            expect(halo[0], `${mode} halo left pixel is flush with the header`).toBe(panel[0]);
            expect(halo[1], `${mode} halo right pixel is flush with the header`).toBe(panel[1]);
            expect(halo[0], `${mode} halo left pixel is flush with the scoreboard`).toBe(score[0]);
            expect(halo[1], `${mode} halo right pixel is flush with the scoreboard`).toBe(score[1]);
            expect(coloredRing(pixel(halo[0] - 1, haloY)), `${mode} no halo bleed left`).toBe(false);
            expect(coloredRing(pixel(halo[1] + 1, haloY)), `${mode} no halo bleed right`).toBe(false);
        }
    });
});

/**
 * Desktop reference guard: at 1280×900 the field must stay the exact 420×420 box of
 * the reference build in the exact same place. A "square fix" that shrinks or moves
 * the reference viewport is a regression, not a fix.
 */
test.describe('reactive shell: desktop reference arena', () => {
    test.use({ viewport: { width: 1280, height: 900 } });
    test.skip(({ browserName }) => browserName !== 'chromium', 'layout checks run on Chromium');

    test('keeps the 420 px field in place at 1280×900', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('#container')).toBeVisible();
        // Web font swap can move the workspace; measure after it has settled.
        await page.evaluate(() => document.fonts.ready.then(() => true));

        await expectSquareArena(page);

        const arena = await readArena(page);
        const container = arena.container!;
        expect(container.width).toBeCloseTo(420, 0);
        expect(container.height).toBeCloseTo(420, 0);
        expect(container.x).toBeCloseTo(430, 0);
        expect(container.y).toBeCloseTo(148, 0);

        // Centred in the workspace: the two margins name the same box twice.
        const workspace = arena.workspace!;
        const left = container.x - workspace.x;
        const right = workspace.x + workspace.width - (container.x + container.width);
        expect(left).toBeCloseTo(right, 0);
    });
});
