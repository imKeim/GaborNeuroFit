import { test, expect, type Page } from '@playwright/test';

/**
 * Acceptance: the shell stays usable at every window it can be given, and it says so
 * out loud when the window is the wrong shape.
 *
 * "Liquid" here is a list of measurable promises, not a look: the page never scrolls
 * sideways, the arena stays a playable square, the dock never climbs over it, the
 * wordmark is never cut, the settings sheet fits, and the canvas bitmap follows the
 * CSS box (a stale bitmap is a blurry stimulus). The full grid lives in
 * `scripts/audit/liquidity.mjs`; these four sizes pin the ends of it.
 */
test.describe('reactive shell: the layout stays liquid', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    /** Below this side the stimulus is too small to train on. */
    const MIN_ARENA = 260;

    /** The ends of the grid: the narrowest phone, a small phone, the owner's Pixel 7, the reference desktop. */
    const SIZES = [
        { width: 320, height: 568 },
        { width: 360, height: 640 },
        { width: 412, height: 915 },
        { width: 1280, height: 900 },
    ];

    interface Geometry {
        overflowX: number;
        arenaWidth: number;
        arenaHeight: number;
        arenaBottom: number;
        dockTop: number;
        brandClip: number;
        bufferWidth: number;
        bufferExpected: number;
    }

    async function geometry(page: Page): Promise<Geometry> {
        return page.evaluate(() => {
            const arena = document.getElementById('container')!.getBoundingClientRect();
            const dock = document.getElementById('bottom-dock')!.getBoundingClientRect();
            const title = document.getElementById('app-title')!;
            const overlay = document.getElementById('overlayCanvas') as HTMLCanvasElement;
            const dpr = window.devicePixelRatio || 1;
            return {
                overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                arenaWidth: arena.width,
                arenaHeight: arena.height,
                arenaBottom: arena.bottom,
                dockTop: dock.top,
                brandClip: title.scrollWidth - title.clientWidth,
                bufferWidth: overlay.width,
                bufferExpected: Math.min(1024, Math.max(1, Math.round(arena.width * dpr))),
            };
        });
    }

    for (const size of SIZES) {
        test(`${size.width}x${size.height} keeps the scene inside the window`, async ({ page }) => {
            await page.setViewportSize(size);
            await page.goto('/');
            await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'gabor');

            const box = await geometry(page);
            expect(box.overflowX, 'the document must not scroll sideways').toBeLessThanOrEqual(0);
            expect(Math.abs(box.arenaWidth - box.arenaHeight), 'the arena must stay a square').toBeLessThan(0.6);
            expect(box.arenaWidth, 'the arena must stay playable').toBeGreaterThanOrEqual(MIN_ARENA);
            expect(box.dockTop, 'the dock must not climb over the arena').toBeGreaterThanOrEqual(box.arenaBottom - 1);
            expect(box.brandClip, 'the wordmark must never be cut').toBeLessThanOrEqual(0);
            expect(box.bufferWidth, 'the canvas bitmap must follow the CSS box').toBe(box.bufferExpected);

            // The settings sheet is the tallest surface of the shell: it has to fit.
            await page.locator('#btn-settings').click({ force: true });
            const sheet = await page.evaluate(() => {
                const content = document.querySelector('#settings-modal .modal-content');
                if (!content) return null;
                const rect = content.getBoundingClientRect();
                return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
            });
            expect(sheet).not.toBeNull();
            expect(sheet!.top, 'sheet top').toBeGreaterThanOrEqual(-0.5);
            expect(sheet!.left, 'sheet left').toBeGreaterThanOrEqual(-0.5);
            expect(sheet!.bottom, 'sheet bottom').toBeLessThanOrEqual(size.height + 0.5);
            expect(sheet!.right, 'sheet right').toBeLessThanOrEqual(size.width + 0.5);
        });
    }
});

/**
 * A phone lying on its side is a phone, not a small desktop: the shell asks for the
 * portrait instead of squeezing the arena into a thumbnail. The Pixel 7 is 915x412 in
 * landscape and used to slip past the old `max-width: 900px` guard.
 */
test.describe('reactive shell: a landscape phone asks to be turned', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    test.use({ viewport: { width: 915, height: 412 }, hasTouch: true });

    test('covers the app instead of shrinking the arena', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('#rotation-blocker')).toHaveCSS('display', 'flex');
        await expect(page.locator('#app-wrapper')).toHaveCSS('display', 'none');

        const covered = await page.evaluate(() => {
            const shield = document.getElementById('rotation-blocker')!;
            const rect = shield.getBoundingClientRect();
            return rect.width >= window.innerWidth - 1 && rect.height >= window.innerHeight - 1;
        });
        expect(covered, 'the shield must cover the whole viewport').toBe(true);
        // The same nazar as the header brands the portrait shield, rendered through
        // the local Twemoji asset rather than the device's own emoji font.
        const mark = page.locator('#rotation-mark img.emoji');
        await expect(mark).toBeVisible();
        await expect(mark).toHaveAttribute('src', /1f9ff\.svg$/);
        await expect(page.locator('#rotation-text')).toContainText(/rotate/i);
    });
});

/**
 * The same landscape window on a desktop is a resized window, not a phone: nothing to
 * rotate, so the shell keeps working and the arena stays playable.
 */
test.describe('reactive shell: a short desktop window keeps working', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    test.use({ viewport: { width: 915, height: 412 } });

    test('shows the app because the pointer is fine', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('#rotation-blocker')).toHaveCSS('display', 'none');
        const arena = await page.evaluate(() => document.getElementById('container')!.getBoundingClientRect().width);
        expect(arena).toBeGreaterThan(0);
    });
});
