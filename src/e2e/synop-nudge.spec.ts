import { test, expect, type Page } from '@playwright/test';

/**
 * Acceptance: the edges of the synoptophore arena steer the target on a phone and
 * with a mouse, the way the legacy build did (`main:src/controller/interaction.ts`).
 *
 * A tap in the outer quarter of an edge nudges one logical pixel (north/south/west/
 * east, corners on both axes); holding repeats at 20 Hz after a 250 ms delay; the
 * middle half still drags the target and a finger that moves past 8 logical pixels
 * hands the gesture over to that drag.
 */
test.describe('synoptophore: border tap and hold', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    const arena = (page: Page) => page.locator('#container');
    const start = (page: Page) => page.locator('#btn-start');

    /** The idle trigger pulses, so Playwright's stability check would wait forever. */
    const clickStart = (page: Page) => start(page).click({ force: true });

    async function beginAligning(page: Page): Promise<void> {
        await page.goto('/?mode=synoptophore');
        await expect(arena(page)).toHaveAttribute('data-app-mode', 'synoptophore');
        await clickStart(page);
        await expect(start(page)).toHaveText(/Lock Fusion/, { timeout: 3000 });
    }

    /** Reads the live deviation badge in logical pixels. */
    async function readAxis(page: Page, axis: 'x' | 'y'): Promise<number> {
        const text = (await page.locator(`#badge-prism-${axis}`).textContent()) ?? '';
        const match = (axis === 'x' ? /X: ([+-]?\d+)px/ : /Y: ([+-]?\d+)px/).exec(text);
        if (!match) throw new Error(`no ${axis} deviation in "${text}"`);
        return Number(match[1]);
    }

    async function at(page: Page, nx: number, ny: number): Promise<{ x: number; y: number; width: number }> {
        const box = await arena(page).boundingBox();
        if (!box) throw new Error('arena is not laid out');
        return { x: box.x + box.width * nx, y: box.y + box.height * ny, width: box.width };
    }

    async function tap(page: Page, nx: number, ny: number): Promise<void> {
        const point = await at(page, nx, ny);
        await page.mouse.move(point.x, point.y);
        await page.mouse.down();
        await page.mouse.up();
    }

    test('a tap on each cardinal edge nudges the target by one step', async ({ page }) => {
        await beginAligning(page);
        await page.evaluate(() => document.fonts?.ready);
        await page.waitForTimeout(100);
        const chipWidths = () =>
            page.evaluate(() => [...document.querySelectorAll('#synop-indicators .badge')].map((el) => Math.round(el.getBoundingClientRect().width)));
        const widths = await chipWidths();

        await tap(page, 0.5, 10 / 100);
        await expect.poll(() => readAxis(page, 'y')).toBe(-1);
        await expect.poll(() => readAxis(page, 'x')).toBe(0);
        // Dynamic chips grow for a signed value and return to the zero-width pill.
        await expect.poll(async () => (await chipWidths())[1]).toBeGreaterThan(widths[1] + 3);

        await tap(page, 0.5, 90 / 100);
        await expect.poll(() => readAxis(page, 'y')).toBe(0);
        await expect.poll(async () => (await chipWidths())[1]).toBe(widths[1]);

        await tap(page, 10 / 100, 0.5);
        await expect.poll(() => readAxis(page, 'x')).toBe(-1);
        // The delta in prism diopters rolls like the pixel readout.
        await expect(page.locator('#badge-prism-x')).toContainText('-0.06Δ');
        await expect
            .poll(() => page.evaluate(() => document.querySelectorAll('#badge-prism-x .roll-cell--up, #badge-prism-x .roll-cell--down').length))
            .toBeGreaterThan(0);
        await expect.poll(async () => (await chipWidths())[0]).toBeGreaterThan(widths[0] + 3);

        await tap(page, 90 / 100, 0.5);
        await expect.poll(() => readAxis(page, 'x')).toBe(0);
        await expect.poll(chipWidths).toEqual(widths);
    });

    test('a corner tap nudges both axes and a centre tap leaves the target alone', async ({ page }) => {
        await beginAligning(page);

        await tap(page, 0.5, 0.5);
        await page.waitForTimeout(120);
        expect(await readAxis(page, 'x')).toBe(0);
        expect(await readAxis(page, 'y')).toBe(0);

        await tap(page, 0.1, 0.1);
        await expect.poll(() => readAxis(page, 'x')).toBe(-1);
        await expect.poll(() => readAxis(page, 'y')).toBe(-1);

        await tap(page, 0.9, 0.9);
        await expect.poll(() => readAxis(page, 'x')).toBe(0);
        await expect.poll(() => readAxis(page, 'y')).toBe(0);
    });

    test('holding repeats the step and releasing stops it', async ({ page }) => {
        await beginAligning(page);
        const top = await at(page, 0.5, 0.1);

        await page.mouse.move(top.x, top.y);
        await page.mouse.down();

        // Immediate step then the 250 ms delay and 20 Hz repeat.
        await expect.poll(() => readAxis(page, 'y'), { timeout: 2000 }).toBeLessThanOrEqual(-3);
        await page.mouse.up();

        const stopped = await readAxis(page, 'y');
        await page.waitForTimeout(300);
        expect(await readAxis(page, 'y')).toBe(stopped);
    });

    test('dragging past 8 logical pixels on an edge hands over to the regular drag', async ({ page }) => {
        await beginAligning(page);
        const corner = await at(page, 0.1, 0.1);
        const travel = 60;

        await page.mouse.move(corner.x, corner.y);
        await page.mouse.down();
        // The edge hold steps once immediately.
        await expect.poll(() => readAxis(page, 'x')).toBe(-1);

        await page.mouse.move(corner.x + travel, corner.y);
        const expected = Math.min(50, Math.round(travel * (256 / corner.width)));
        await expect.poll(() => readAxis(page, 'x')).toBeGreaterThanOrEqual(expected - 1);
        // The drag is measured from the press origin, not from the held step.
        await expect.poll(() => readAxis(page, 'y')).toBe(0);

        await page.mouse.up();
        const stopped = await readAxis(page, 'x');
        await page.waitForTimeout(300);
        expect(await readAxis(page, 'x')).toBe(stopped);
    });

    test('pausing stops a running hold', async ({ page }) => {
        await beginAligning(page);
        const bottom = await at(page, 0.5, 0.9);

        await page.mouse.move(bottom.x, bottom.y);
        await page.mouse.down();
        await expect.poll(() => readAxis(page, 'y'), { timeout: 2000 }).toBeGreaterThanOrEqual(2);

        await page.keyboard.press('p');
        await expect(arena(page)).toHaveAttribute('data-paused', 'true');
        // One in-flight step may land around the pause, so settle before measuring.
        await page.waitForTimeout(100);
        const frozen = await readAxis(page, 'y');
        await page.waitForTimeout(300);
        expect(await readAxis(page, 'y')).toBe(frozen);

        await page.mouse.up();
    });
});

test.describe('synoptophore: border nudge on a touch screen', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'CDP touch input is Chromium-only');

    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test('a finger tap moves one step and a finger hold repeats', async ({ page }) => {
        await page.goto('/?mode=synoptophore');
        await page.locator('#btn-start').click({ force: true });
        await expect(page.locator('#btn-start')).toHaveText(/Lock Fusion/, { timeout: 3000 });

        const box = await page.locator('#container').boundingBox();
        if (!box) throw new Error('arena is not laid out');
        const client = await page.context().newCDPSession(page);

        const tapPoint = { x: box.x + box.width * 0.1, y: box.y + box.height * 0.9 };
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tapPoint] });
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await expect(page.locator('#badge-prism-x')).toContainText('X: -1px');
        await expect(page.locator('#badge-prism-y')).toContainText('Y: +1px');

        const holdPoint = { x: box.x + box.width * 0.9, y: box.y + box.height * 0.1 };
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [holdPoint] });
        await expect
            .poll(
                async () => {
                    const text = (await page.locator('#badge-prism-x').textContent()) ?? '';
                    return Number(/X: ([+-]?\d+)px/.exec(text)?.[1] ?? 0);
                },
                { timeout: 2500 }
            )
            .toBeGreaterThan(0);
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    });
});
