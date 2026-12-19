import fs from 'node:fs';
import { test, expect, type CDPSession, type Page } from '@playwright/test';

/**
 * Touch contract of the hint controls:
 * - A finger tap on Pause/Resume/Reset (and the other hint buttons) shows the
 *   caption in the status bar and keeps it for the hover budget, even when the
 *   button is already focused from the previous tap.
 * - Moving between captions rolls the hint like a mouse hover.
 * - A long press holds the hint for as long as the finger is down, does not
 *   trigger the button on release and lingers 2.5 s afterwards.
 * - Decorative images cannot be dragged or open a context menu / image download;
 *   text fields and links keep their native menu.
 */
test.describe('touch hints and asset guard', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'CDP touch input is Chromium-only');

    test.use({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
    });

    const seed = (page: Page) =>
        page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { lang: 'en' },
                    gabor: { timerLimitMinutes: 2 },
                }),
            );
        });

    const pointOf = async (page: Page, selector: string): Promise<{ x: number; y: number }> => {
        const box = await page.locator(selector).boundingBox();
        if (!box) throw new Error(`${selector} is not laid out`);
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };

    /** A real finger tap through CDP: touch down, a short hold, touch up. */
    const touchTap = async (
        client: CDPSession,
        page: Page,
        point: { x: number; y: number },
        holdMs = 60,
    ): Promise<void> => {
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
        await page.waitForTimeout(holdMs);
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };

    const startRecordingRoll = (page: Page): Promise<void> =>
        page.evaluate(() => {
            const bar = document.getElementById('mode-status-bar')!;
            const seen: string[] = [];
            (window as unknown as { __roll: string[] }).__roll = seen;
            const observer = new MutationObserver(() => {
                if (!seen.includes(bar.className)) seen.push(bar.className);
            });
            observer.observe(bar, { attributes: true, attributeFilter: ['class'] });
            (window as unknown as { __rollStop: () => void }).__rollStop = () => observer.disconnect();
        });

    const stopRecordingRoll = (page: Page): Promise<string[]> =>
        page.evaluate(() => {
            (window as unknown as { __rollStop: () => void }).__rollStop();
            return (window as unknown as { __roll: string[] }).__roll;
        });

    test('keeps timer captions visible through repeated touch taps and rolls between them', async ({ page }) => {
        await seed(page);
        await page.goto('/');
        const client = await page.context().newCDPSession(page);
        const toggle = await pointOf(page, '#btn-timer-toggle');
        const reset = await pointOf(page, '#btn-timer-reset');
        const bar = page.locator('#mode-status-bar');
        const hint = page.locator('#status-hint');
        const capsule = page.locator('#timer-capsule');

        // First tap: Start timer, then the button becomes Pause timer.
        await touchTap(client, page, toggle);
        await expect(bar).toHaveClass(/hint-mode/);
        await expect(hint).toHaveText('Start timer');
        await expect(capsule).toHaveClass(/timer-capsule--active/);
        // Let the first one-second tick spend part of the budget, so a pause lands
        // on Resume timer instead of Start timer.
        await page.waitForTimeout(1100);
        await expect(bar).toHaveClass(/hint-mode/);

        // Second tap on the same, already focused button must still show and roll.
        await startRecordingRoll(page);
        await touchTap(client, page, toggle);
        await expect(hint).toHaveText('Pause timer');
        await expect(bar).toHaveClass(/hint-mode/);
        const pauseRoll = await stopRecordingRoll(page);
        expect(pauseRoll.some((name) => /hint-swap-out/.test(name)), 'hint rolls out').toBe(true);
        expect(pauseRoll.some((name) => /hint-swap-in/.test(name)), 'hint rolls in').toBe(true);
        await expect(capsule).not.toHaveClass(/timer-capsule--active/);
        await page.waitForTimeout(400);
        await expect(hint).toHaveText('Pause timer');

        // Third tap: Resume timer, again on the same focused button.
        await startRecordingRoll(page);
        await touchTap(client, page, toggle);
        await expect(hint).toHaveText('Resume timer');
        const resumeRoll = await stopRecordingRoll(page);
        expect(resumeRoll.some((name) => /hint-swap-out/.test(name)), 'resume caption rolls out').toBe(true);
        expect(resumeRoll.some((name) => /hint-swap-in/.test(name)), 'resume caption rolls in').toBe(true);
        await expect(capsule).toHaveClass(/timer-capsule--active/);
        await page.waitForTimeout(400);
        await expect(hint).toHaveText('Resume timer');

        // Reset has its own caption and its own lingering tap; a second tap keeps it too.
        await startRecordingRoll(page);
        await touchTap(client, page, reset);
        await expect(hint).toHaveText('Reset timer');
        const resetRoll = await stopRecordingRoll(page);
        expect(resetRoll.some((name) => /hint-swap-out/.test(name)), 'reset caption swaps in').toBe(true);
        await expect(capsule).not.toHaveClass(/timer-capsule--active/);
        await expect(capsule).toContainText('02:00');
        await page.waitForTimeout(400);
        await expect(hint).toHaveText('Reset timer');

        await touchTap(client, page, reset);
        await page.waitForTimeout(400);
        await expect(bar).toHaveClass(/hint-mode/);
        await expect(hint).toHaveText('Reset timer');
    });

    test('a long press holds the hint like hover and does not activate the button', async ({ page }) => {
        await seed(page);
        await page.goto('/');
        const client = await page.context().newCDPSession(page);
        const toggle = await pointOf(page, '#btn-timer-toggle');
        const bar = page.locator('#mode-status-bar');
        const hint = page.locator('#status-hint');
        const capsule = page.locator('#timer-capsule');

        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [toggle] });
        await page.waitForTimeout(100);
        await expect(bar).toHaveClass(/hint-mode/);
        await expect(hint).toHaveText('Start timer');

        // Keep holding past the 2.5 s hover budget: the hint must stay visible.
        await page.waitForTimeout(2700);
        await expect(bar).toHaveClass(/hint-mode/);
        await expect(hint).toHaveText('Start timer');
        await expect(capsule).not.toHaveClass(/timer-capsule--active/);

        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(400);
        // The long press is a hover, not a click: the timer stays idle.
        await expect(capsule).not.toHaveClass(/timer-capsule--active/);
        await expect(bar).toHaveClass(/hint-mode/);
        await expect(hint).toHaveText('Start timer');

        await page.waitForTimeout(1000);
        await expect(bar).toHaveClass(/hint-mode/);
        await expect(bar).not.toHaveClass(/hint-mode/, { timeout: 2500 });
    });

    test('blocks image dragging and context menus while keeping text fields and links usable', async ({ page }) => {
        await seed(page);
        await page.goto('/');
        await page.click('#btn-brand');
        await expect(page.locator('.brand-about__link')).toBeVisible();

        const result = await page.evaluate(() => {
            const contextPrevented = (element: Element): boolean => {
                const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
                element.dispatchEvent(event);
                return event.defaultPrevented;
            };
            const dragPrevented = (element: Element): boolean => {
                const event = new Event('dragstart', { bubbles: true, cancelable: true });
                element.dispatchEvent(event);
                return event.defaultPrevented;
            };
            const tomato = document.querySelector('.timer-capsule__tomato') as HTMLElement;
            const emoji = document.querySelector('#btn-mute img.emoji') as HTMLElement;
            const capsule = document.getElementById('timer-capsule') as HTMLElement;
            const input = document.getElementById('input-new-profile') as HTMLElement;
            const link = document.querySelector('.brand-about__link') as HTMLElement;
            const tomatoStyle = getComputedStyle(tomato);
            return {
                tomatoContext: contextPrevented(tomato),
                emojiContext: contextPrevented(emoji),
                capsuleContext: contextPrevented(capsule),
                inputContext: contextPrevented(input),
                linkContext: contextPrevented(link),
                tomatoDrag: dragPrevented(tomato),
                emojiDrag: dragPrevented(emoji),
                tomatoPointerEvents: tomatoStyle.pointerEvents,
                emojiPointerEvents: getComputedStyle(emoji).pointerEvents,
                tomatoUserSelect: tomatoStyle.userSelect,
            };
        });

        expect(result.tomatoContext, 'tomato context menu is blocked').toBe(true);
        expect(result.emojiContext, 'emoji context menu is blocked').toBe(true);
        expect(result.capsuleContext, 'capsule context menu is blocked').toBe(true);
        expect(result.tomatoDrag, 'tomato drag is blocked').toBe(true);
        expect(result.emojiDrag, 'emoji drag is blocked').toBe(true);
        expect(result.inputContext, 'profile name field keeps its menu').toBe(false);
        expect(result.linkContext, 'source link keeps its menu').toBe(false);
        expect(result.tomatoPointerEvents).toBe('none');
        expect(result.emojiPointerEvents).toBe('none');
        expect(result.tomatoUserSelect).toBe('none');
        // Safari's long-press callout is not exposed in Chromium's computed style,
        // so the declaration is checked at the stylesheet source.
        expect(fs.readFileSync('src/ui/styles/02-reset.css', 'utf8')).toContain(
            '-webkit-touch-callout: none;',
        );
    });
});
