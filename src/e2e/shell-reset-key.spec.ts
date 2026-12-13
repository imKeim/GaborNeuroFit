import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';

/**
 * Acceptance: the `[R]` in the label of `#btn-reset` is a real binding.
 *
 * The synoptophore target starts at the centre, the user drags it away, and a press
 * of the physical R brings it back — exactly like the button. The assertion reads
 * painted pixels of the arena (centroid of the saturated vergence targets), not a
 * class name, so a key that is bound but never reaches the renderer still fails.
 *
 * RU `к` is the same physical key and must work too (`main:src/ui/controls.ts:342`).
 * Outside `synoptophore`/`aligning` the machine guard is the authority: the key may
 * only be pressed there, and it must change nothing anywhere else.
 */
test.describe('reactive shell: the r key resets the deviation', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    interface Offset {
        x: number;
        y: number;
        pixels: number;
    }

    /**
     * Centroid of the strongly coloured pixels of the arena, relative to its centre.
     * The vergence targets are pink/cyan on the neutral grey field (127), so the
     * saturated pixels are the targets and nothing else.
     */
    async function targetOffset(page: Page): Promise<Offset> {
        const shot = await page.locator('#overlayCanvas').screenshot();
        const { data, info } = await sharp(shot).raw().toBuffer({ resolveWithObject: true });
        const channels = info.channels;
        let sumX = 0;
        let sumY = 0;
        let count = 0;
        for (let y = 0; y < info.height; y += 1) {
            for (let x = 0; x < info.width; x += 1) {
                const offset = (y * info.width + x) * channels;
                const red = data[offset];
                const green = data[offset + 1];
                const blue = data[offset + 2];
                const saturation = Math.max(red, green, blue) - Math.min(red, green, blue);
                if (saturation <= 30) continue;
                sumX += x;
                sumY += y;
                count += 1;
            }
        }
        expect(count).toBeGreaterThan(100);
        return {
            x: sumX / count - info.width / 2,
            y: sumY / count - info.height / 2,
            pixels: count,
        };
    }

    /**
     * A real key on a Russian layout: the browser reports the Cyrillic character as
     * `key` while `code` stays the physical key. Playwright's `keyboard.press` only
     * accepts its own key names, so the RU pass goes through CDP input.
     */
    async function pressRussianR(page: Page): Promise<void> {
        const cdp = await page.context().newCDPSession(page);
        const base = { key: 'к', code: 'KeyR', windowsVirtualKeyCode: 82, nativeVirtualKeyCode: 82 };
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text: 'к' });
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
        await cdp.detach();
    }

    const expectCentred = (offset: Offset): void => {
        expect(Math.abs(offset.x)).toBeLessThan(5);
        expect(Math.abs(offset.y)).toBeLessThan(5);
    };

    /** Drags the target away from the centre and returns the resulting offset. */
    async function dragAway(page: Page, dx: number, dy: number): Promise<Offset> {
        const box = await page.locator('#container').boundingBox();
        expect(box).not.toBeNull();
        const startX = box!.x + box!.width / 2;
        const startY = box!.y + box!.height / 2;
        await page.mouse.move(startX, startY);
        await page.mouse.down();
        await page.mouse.move(startX + dx, startY + dy, { steps: 8 });
        await page.mouse.up();
        await page.waitForTimeout(250);
        return targetOffset(page);
    }

    /** Boots the synoptophore in alignment with a static (flicker-free) frame. */
    async function startAlignment(page: Page): Promise<void> {
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({
                version: 2,
                system: { mode: 'synoptophore' },
                synop: { flicker: false },
            }));
        });
        await page.goto('/?mode=synoptophore');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'synoptophore');
        // `#btn-start` pulses in idle, so Playwright's stability check never settles.
        await page.locator('#btn-start').click({ force: true });
        await expect(page.locator('#container')).toHaveAttribute('data-synop-state', 'align', { timeout: 3000 });
    }

    test('r brings the dragged target back to the centre', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));

        await startAlignment(page);
        expectCentred(await targetOffset(page));

        const dragged = await dragAway(page, 60, 40);
        expect(Math.hypot(dragged.x, dragged.y)).toBeGreaterThan(8);

        await page.keyboard.press('r');
        await page.waitForTimeout(250);
        expectCentred(await targetOffset(page));

        expect(errors).toEqual([]);
    });

    test('the RU layout letter к resets too', async ({ page }) => {
        await startAlignment(page);

        const dragged = await dragAway(page, 50, 30);
        expect(Math.hypot(dragged.x, dragged.y)).toBeGreaterThan(6);

        await pressRussianR(page);
        await page.waitForTimeout(250);
        expectCentred(await targetOffset(page));
    });

    test('r leaves Gabor and RDS alone', async ({ page }) => {
        // A static patch with no flicker is painted exactly once, so the frame can be
        // compared byte for byte across the key press.
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({
                version: 2,
                gabor: {
                    preset: 'custom',
                    static: true,
                    flicker: false,
                    crowding: { enabled: false, dynamic: false },
                },
            }));
        });
        await page.goto('/');
        const container = page.locator('#container');
        await expect(container).toHaveAttribute('data-app-mode', 'gabor');
        await page.locator('#btn-start').click({ force: true });
        await expect(page.locator('#btn-start')).toHaveText(/Re-Flash/, { timeout: 3000 });

        // The cross sits above the canvas inside the element screenshot and starts its
        // 150 ms fade exactly at `awaiting`. Let it settle, otherwise the comparison
        // would race the fade instead of testing the stimulus frame.
        await expect
            .poll(() => page.evaluate(() => getComputedStyle(document.getElementById('cross')!).opacity))
            .toBe('0');

        const before = await page.locator('#overlayCanvas').screenshot();
        await page.keyboard.press('r');
        await page.waitForTimeout(250);
        const after = await page.locator('#overlayCanvas').screenshot();
        expect(after.equals(before)).toBe(true);
        await expect(page.locator('#status-hint')).not.toContainText(/Reset Deviation/i);
        await expect(page.locator('#btn-start')).toHaveText(/Re-Flash/);

        // RDS: the noise loop owns the frame, so the invariant is the stimulus state
        // and the hint bar — the reset must not report an action it refused.
        await page.goto('/?mode=rds');
        await expect(container).toHaveAttribute('data-app-mode', 'rds');
        await page.locator('#btn-start').click({ force: true });
        await expect(container).toHaveAttribute('data-cross-state', 'white-halo', { timeout: 3000 });

        await page.keyboard.press('r');
        await page.waitForTimeout(250);
        await expect(container).toHaveAttribute('data-cross-state', 'white-halo');
        await expect(page.locator('#status-hint')).not.toContainText(/Reset Deviation/i);
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'rds');
    });
});
