import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const APP_VERSION = (
    JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }
).version;

/**
 * The header nazar is an Easter egg: it sits in a lighter circular backing like the
 * HUD buttons (without any sharpening filter on the Twemoji artwork), shows a status
 * hint on hover, and opens the small author card on click. The card is labelless
 * layout-wise, closes on Escape or an outside click, and never pauses the session.
 */
test.describe('header nazar and author card', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'interaction checks run on Chromium');

    test('keeps the default nazar colours inside a circular button-like backing', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/');
        const brand = await page.evaluate(() => {
            const button = document.getElementById('btn-brand')!;
            const image = button.querySelector('img.emoji')!;
            const buttonStyle = getComputedStyle(button);
            const imageStyle = getComputedStyle(image);
            const box = button.getBoundingClientRect();
            return {
                tag: button.tagName.toLowerCase(),
                role: button.getAttribute('type'),
                radius: buttonStyle.borderRadius,
                background: buttonStyle.backgroundColor,
                imageFilter: imageStyle.filter,
                imageBoxShadow: imageStyle.boxShadow,
                width: box.width,
                height: box.height,
            };
        });
        expect(brand.tag).toBe('button');
        expect(brand.role).toBe('button');
        expect(brand.radius).toBe('50%');
        expect(brand.background).not.toBe('rgba(0, 0, 0, 0)');
        expect(brand.imageFilter).toBe('none');
        expect(brand.imageBoxShadow).toBe('none');
        expect(brand.width).toBe(brand.height);
        expect(brand.width).toBe(26);
    });

    test('hover shows the hint, click opens the author card, Escape and outside click close it', async ({ page }) => {
        await page.goto('/');

        await page.hover('#btn-brand');
        await expect(page.locator('#mode-status-bar')).toHaveClass(/hint-mode/);
        await expect(page.locator('#status-hint')).toHaveText(/author, version and license/i);

        const trigger = page.locator('#btn-brand');
        const card = page.locator('#brand-about');
        await expect(trigger).toHaveAttribute('aria-expanded', 'false');
        await trigger.click();
        await expect(card).toBeVisible();
        await expect(trigger).toHaveAttribute('aria-expanded', 'true');
        await expect(card).toContainText('GaborNeuroFit');
        await expect(card).toContainText(`v${APP_VERSION}`);
        await expect(card).toContainText('Pavel Korotkov');
        await expect(card.locator('a')).toHaveAttribute('href', 'https://github.com/imKeim/GaborNeuroFit/tree/main');

        await page.keyboard.press('Escape');
        await expect(card).toHaveCount(0);
        await expect(trigger).toBeFocused();
        await expect(trigger).toHaveAttribute('aria-expanded', 'false');
        // Escape closed the Easter egg only: the session was not paused or started.
        await expect(page.locator('#container')).not.toHaveAttribute('data-paused', 'true');

        await trigger.click();
        await expect(card).toBeVisible();
        await page.locator('#score-board').click();
        await expect(card).toHaveCount(0);
    });

    test('keyboard focus on the nazar keeps a full unclipped circular ring', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/');
        await page.keyboard.press('Tab');
        await expect(page.locator('#btn-brand')).toBeFocused();
        const ring = await page.evaluate(() => {
            const button = document.getElementById('btn-brand')!;
            const title = document.getElementById('app-title')!;
            const buttonStyle = getComputedStyle(button);
            return {
                focusVisible: button.matches(':focus-visible'),
                radius: buttonStyle.borderRadius,
                shadow: buttonStyle.boxShadow,
                titleOverflow: getComputedStyle(title).overflow,
                buttonBox: button.getBoundingClientRect().toJSON(),
                titleBox: title.getBoundingClientRect().toJSON(),
            };
        });
        expect(ring.focusVisible).toBe(true);
        expect(ring.radius).toBe('50%');
        expect(ring.shadow).toContain('rgb(102, 170, 255) 0px 0px 0px 3px');
        // The heading used to clip the 3 px ring at the top/left/bottom because it
        // overlapped the button box exactly; the ellipsis lives on .brand-name itself.
        expect(ring.titleOverflow).toBe('visible');
        expect(ring.titleBox.left).toBe(ring.buttonBox.left);
        expect(ring.titleBox.top).toBe(ring.buttonBox.top);
    });

    test('the author card plays its exit animation when clicked away', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-brand');
        const card = page.locator('#brand-about');
        await expect(card).toBeVisible();

        const leaving = await page.evaluate(async () => {
            document.getElementById('score-board')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            await new Promise((resolve) => requestAnimationFrame(resolve));
            const element = document.getElementById('brand-about');
            return element
                ? { present: true, className: element.className, animationName: getComputedStyle(element).animationName }
                : { present: false, className: '', animationName: '' };
        });
        expect(leaving.present).toBe(true);
        expect(leaving.className).toContain('brand-about-leave-active');
        expect(leaving.animationName).toBe('brand-about-out');
        await expect(card).toHaveCount(0);
    });

    test('the author card fits both the phone header and the narrow mark-only width', async ({ page }) => {
        for (const viewport of [
            { width: 320, height: 568 },
            { width: 360, height: 640 },
        ]) {
            await page.setViewportSize(viewport);
            await page.goto('/');
            const title = page.locator('#app-title');
            await expect(title).toBeVisible();
            expect(await page.evaluate(() => {
                const element = document.getElementById('app-title')!;
                return element.scrollWidth - element.clientWidth;
            })).toBeLessThanOrEqual(0);

            await page.click('#btn-brand');
            const card = page.locator('#brand-about');
            await expect(card).toBeVisible();
            const box = await card.boundingBox();
            expect(box).not.toBeNull();
            expect(box!.x).toBeGreaterThanOrEqual(-0.5);
            expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
            expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 0.5);
        }
    });
});
