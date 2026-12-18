import { test, expect, type Page } from '@playwright/test';

/**
 * Acceptance: a horizontal swipe across the arena answers the trial, exactly like the
 * `A`/`D` keys and the two side buttons.
 *
 * The gesture was documented in the README (`swipe left`, `swipe right`) and lived in
 * `main:src/ui/controls.ts`, but the reactive shell never ported it: the arena only
 * dragged the synoptophore target and started a flash on tap. These tests read the
 * scoreline and the trigger label, so a swipe that silently does nothing fails, and a
 * swipe that secretly falls through to `primary()` fails too.
 */
test.describe('arena swipe answers', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    const arena = (page: Page) => page.locator('#container');
    const start = (page: Page) => page.locator('#btn-start');
    const score = (page: Page) => page.locator('#score-text');

    /** The idle trigger pulses, so Playwright's stability check would wait forever. */
    const clickStart = (page: Page) => start(page).click({ force: true });

    async function point(page: Page, fraction: number): Promise<{ x: number; y: number }> {
        const box = await arena(page).boundingBox();
        if (!box) throw new Error('arena is not laid out');
        return { x: box.x + box.width * fraction, y: box.y + box.height / 2 };
    }

    /**
     * A flick, not a drag: the gesture is one immediate move, because the reference
     * threshold is 300 ms and a scripted multi-step drag under parallel load is slow
     * enough to be a legitimate drag. The clinical gesture is the same either way.
     */
    async function flick(page: Page, fromFraction: number, toFraction: number): Promise<void> {
        const from = await point(page, fromFraction);
        const to = await point(page, toFraction);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y);
        await page.mouse.up();
    }

    /** Opens a trial and waits for the answer phase, like a patient would. */
    async function awaitAnswer(page: Page): Promise<void> {
        await clickStart(page);
        await expect(start(page)).toHaveText(/Re-Flash/, { timeout: 3000 });
    }

    test('a leftward flick answers without starting another trial', async ({ page }) => {
        await page.goto('/');
        await awaitAnswer(page);

        await flick(page, 0.75, 0.25);

        // Exactly one attempt: a swipe that also fell through to `primary()` would have
        // re-exposed the stimulus, and a double answer would have counted twice.
        await expect(score(page)).toHaveText(/Total: 1\b/);
    });

    test('a rightward flick answers as well', async ({ page }) => {
        await page.goto('/');
        await awaitAnswer(page);

        await flick(page, 0.25, 0.75);

        await expect(score(page)).toHaveText(/Total: 1\b/);
    });

    test('a slow drag is not an answer', async ({ page }) => {
        await page.goto('/');
        await awaitAnswer(page);

        const from = await point(page, 0.75);
        const to = await point(page, 0.25);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.waitForTimeout(400);
        await page.mouse.move(to.x, to.y);
        await page.mouse.up();

        await expect(score(page)).toHaveText(/Total: 0$/);
    });

    test('a vertical drag is not an answer', async ({ page }) => {
        await page.goto('/');
        await awaitAnswer(page);

        const box = await arena(page).boundingBox();
        if (!box) throw new Error('arena is not laid out');
        const x = box.x + box.width / 2;
        await page.mouse.move(x, box.y + box.height * 0.8);
        await page.mouse.down();
        await page.mouse.move(x, box.y + box.height * 0.2);
        await page.mouse.up();

        await expect(score(page)).toHaveText(/Total: 0$/);
        await expect(start(page)).toHaveText(/Re-Flash/);
    });

    test('a flick on the idle arena starts nothing', async ({ page }) => {
        await page.goto('/');
        await expect(start(page)).toHaveText(/Start/);

        await flick(page, 0.75, 0.25);

        await expect(score(page)).toHaveText(/Total: 0$/);
        await expect(start(page)).toHaveText(/Start/);
        await expect(start(page)).toBeEnabled();
    });

    test('a paused block refuses the swipe', async ({ page }) => {
        await page.goto('/');
        await awaitAnswer(page);

        await page.keyboard.press('p');
        await expect(arena(page)).toHaveAttribute('data-paused', 'true');

        await flick(page, 0.75, 0.25);

        await expect(score(page)).toHaveText(/Total: 0$/);
    });
});

/**
 * The same gesture with a real finger. Chromium's mouse drags travel through a
 * different event path than a touch, and the mobile regression that started this work
 * was a touch one, so the finger is exercised separately through the DevTools protocol.
 */
test.describe('arena swipe on a touch screen', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'CDP touch input is Chromium-only');

    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test('a finger flick answers the trial', async ({ page }) => {
        await page.goto('/');
        await page.locator('#btn-start').click({ force: true });
        await expect(page.locator('#btn-start')).toHaveText(/Re-Flash/, { timeout: 3000 });

        const box = await page.locator('#container').boundingBox();
        if (!box) throw new Error('arena is not laid out');
        const client = await page.context().newCDPSession(page);
        const y = box.y + box.height / 2;
        const startX = box.x + box.width * 0.8;
        const endX = box.x + box.width * 0.2;

        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y }] });
        for (const fraction of [1 / 3, 2 / 3, 1]) {
            await client.send('Input.dispatchTouchEvent', {
                type: 'touchMove',
                touchPoints: [{ x: startX + (endX - startX) * fraction, y }],
            });
        }
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

        await expect(page.locator('#score-text')).toHaveText(/Total: 1\b/);
    });
});
