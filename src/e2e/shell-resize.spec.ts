import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';

/**
 * Acceptance: the arena keeps the frame it is showing when the window is resized.
 *
 * Assigning `canvas.width/height` clears the bitmap, so a mode that paints once and
 * owns no animation loop loses its frame on a resize unless the shell repaints it.
 * The assertions read real pixels of the arena — the dominant background colour is
 * the modal colour and every pixel that differs from it is painted content — so a
 * cleared canvas fails, not a class name.
 *
 * `?mode=` boots the shell directly into the module; the settings tree is seeded so
 * the frames under test are the static ones (no flicker, no dynamic crowding).
 */
test.describe('reactive shell: the arena survives a resize', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    /** `main` sizes the arena from the viewport; this is a 1280×900 laptop resized by hand. */
    const RESIZED = { width: 1180, height: 780 };

    /**
     * Painted pixels of the arena: everything that is not the dominant (background)
     * colour of the shot. A cleared canvas is one flat colour and yields zero.
     *
     * The clip is the transparency layer, so the WebGL patch below shows through and
     * the watermarks/cross of the container are out of frame. Four pixels are
     * trimmed on every side: the element box is sub-pixel rounded, and the sliver of
     * the container border behind it is not arena content.
     */
    async function paintedPixels(page: Page): Promise<number> {
        const arena = page.locator('#overlayCanvas');
        const box = await arena.boundingBox();
        expect(box).not.toBeNull();
        const shot = await arena.screenshot();
        const { data, info } = await sharp(shot)
            .extract({
                left: 4,
                top: 4,
                width: Math.max(1, Math.floor(box!.width) - 8),
                height: Math.max(1, Math.floor(box!.height) - 8),
            })
            .raw()
            .toBuffer({ resolveWithObject: true });
        const channels = info.channels;
        const histogram = new Map<number, number>();
        for (let index = 0; index < data.length; index += channels) {
            const key = (data[index] << 16) | (data[index + 1] << 8) | data[index + 2];
            histogram.set(key, (histogram.get(key) ?? 0) + 1);
        }
        let background = 0;
        let frequency = -1;
        for (const [key, count] of histogram) {
            if (count > frequency) {
                frequency = count;
                background = key;
            }
        }
        const red = (background >> 16) & 0xff;
        const green = (background >> 8) & 0xff;
        const blue = background & 0xff;
        let painted = 0;
        for (let index = 0; index < data.length; index += channels) {
            const delta = Math.max(
                Math.abs(data[index] - red),
                Math.abs(data[index + 1] - green),
                Math.abs(data[index + 2] - blue)
            );
            if (delta > 12) painted += 1;
        }
        return painted;
    }

    /** Backing-buffer width of the transparency layer, the size the shell rebuilds. */
    const bufferWidth = (page: Page): Promise<number> =>
        page.evaluate(() => (document.getElementById('overlayCanvas') as HTMLCanvasElement).width);

    /**
     * Waits until the resize really rebuilt the bitmaps: the canvas buffer follows
     * the new CSS box (`render.adapter.ts` caps it at 1024) and stopped matching the
     * size measured before the resize. Without this the screenshot can land on the
     * old buffer and the test would pass without ever exercising the repaint.
     */
    const settledBuffer = async (page: Page, previous: number): Promise<void> => {
        await expect
            .poll(
                () =>
                    page.evaluate(() => {
                        const canvas = document.getElementById('overlayCanvas') as HTMLCanvasElement;
                        const rect = canvas.getBoundingClientRect();
                        const dpr = window.devicePixelRatio || 1;
                        return canvas.width - Math.min(1024, Math.max(1, Math.round(rect.width * dpr)));
                    }),
                { timeout: 3000 }
            )
            .toBe(0);
        await expect.poll(() => bufferWidth(page), { timeout: 3000 }).not.toBe(previous);
        // One frame for the repaint that follows the buffer rebuild.
        await page.waitForTimeout(120);
    };

    const seed = async (page: Page, settings: Record<string, unknown>): Promise<void> => {
        await page.addInitScript((raw) => localStorage.setItem('gnf.settings.v2', JSON.stringify(raw)), settings);
    };

    test('keeps the vergence targets of the synoptophore on a static frame', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await seed(page, { version: 2, system: { mode: 'synoptophore' }, synop: { flicker: false } });
        await page.goto('/?mode=synoptophore');

        const container = page.locator('#container');
        await expect(container).toHaveAttribute('data-app-mode', 'synoptophore');
        await expect(page.locator('#btn-start')).toHaveText(/Start Alignment/);

        // `#btn-start` pulses in idle, so Playwright's stability check never settles.
        await page.locator('#btn-start').click({ force: true });
        await expect(container).toHaveAttribute('data-synop-state', 'align', { timeout: 3000 });

        const beforeBuffer = await bufferWidth(page);
        const before = await paintedPixels(page);
        expect(before).toBeGreaterThan(1000);

        await page.setViewportSize(RESIZED);
        await settledBuffer(page, beforeBuffer);

        // Still the same phase: only the resize happened.
        await expect(container).toHaveAttribute('data-synop-state', 'align');
        await expect(container).toHaveAttribute('data-paused', 'false');

        const after = await paintedPixels(page);
        expect(after).toBeGreaterThan(1000);
        // The arena shrank by the same ratio as the window: the targets must scale
        // with it instead of disappearing.
        expect(after).toBeGreaterThan(before * 0.4);

        expect(errors).toEqual([]);
    });

    test('keeps a static Gabor patch on the arena', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        // Static presentation, no flicker and no dynamic crowding: `startGaborLoop`
        // refuses to schedule a frame, so the patch is painted exactly once.
        await seed(page, {
            version: 2,
            gabor: {
                preset: 'custom',
                static: true,
                flicker: false,
                crowding: { enabled: false, dynamic: false },
            },
        });
        await page.goto('/');

        const container = page.locator('#container');
        await expect(container).toHaveAttribute('data-app-mode', 'gabor');
        await page.locator('#btn-start').click({ force: true });

        // The static patch stays up until the answer: the trigger becomes the
        // disabled re-flash and stays there (no timer can move the state).
        const start = page.locator('#btn-start');
        await expect(start).toHaveText(/Re-Flash/, { timeout: 3000 });
        await expect(start).toBeDisabled();
        const beforeBuffer = await bufferWidth(page);
        const before = await paintedPixels(page);
        expect(before).toBeGreaterThan(1000);

        await page.setViewportSize(RESIZED);
        await settledBuffer(page, beforeBuffer);

        await expect(start).toHaveText(/Re-Flash/);
        await expect(container).toHaveAttribute('data-paused', 'false');

        const after = await paintedPixels(page);
        expect(after).toBeGreaterThan(1000);
        expect(after).toBeGreaterThan(before * 0.4);

        expect(errors).toEqual([]);
    });

    test('keeps the stereogram while the noise loop owns the frame', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await page.goto('/?mode=rds');
        const container = page.locator('#container');
        await expect(container).toHaveAttribute('data-app-mode', 'rds');

        await page.locator('#btn-start').click({ force: true });
        await expect(container).toHaveAttribute('data-cross-state', 'white-halo', { timeout: 3000 });
        const beforeBuffer = await bufferWidth(page);
        const before = await paintedPixels(page);
        expect(before).toBeGreaterThan(1000);

        await page.setViewportSize(RESIZED);
        await settledBuffer(page, beforeBuffer);

        await expect(container).toHaveAttribute('data-cross-state', 'white-halo');
        const after = await paintedPixels(page);
        expect(after).toBeGreaterThan(1000);
        expect(after).toBeGreaterThan(before * 0.4);

        expect(errors).toEqual([]);
    });
});
