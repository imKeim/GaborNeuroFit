import { test, expect, type Page } from '@playwright/test';

/**
 * Acceptance: the clinical fatigue timer closes the block mid-phase. `main` kept
 * the shell unpaused on that close — only `isSessionCompleted` and the curtain
 * changed — so the dock stayed clickable and «Сброс сессии» worked with the mouse.
 * The timer close must not inherit the PAUSED lock: `#controls-layout.paused-state`
 * sets `pointer-events: none` and swallows the click even though the button is
 * enabled.
 *
 * The run uses the browser clock: the timer is a one-minute chain of `setTimeout`s,
 * and the test fast-forwards it instead of waiting.
 */
test.describe('Pomodoro timer close', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'the one-minute clock check runs on Chromium');

    const container = (page: Page) => page.locator('#container');
    const start = (page: Page) => page.locator('#btn-start');

    /** Opaque pixels of the arena transparency layer, as the other shell specs count them. */
    const paintedPixels = (page: Page): Promise<number> =>
        page.evaluate(() => {
            const overlay = document.getElementById('overlayCanvas') as HTMLCanvasElement | null;
            if (!overlay) return 0;
            const context = overlay.getContext('2d');
            if (!context) return 0;
            const data = context.getImageData(0, 0, overlay.width, overlay.height).data;
            let painted = 0;
            for (let index = 3; index < data.length; index += 4) {
                if (data[index] > 0) painted += 1;
            }
            return painted;
        });

    test('a timer-completed session resets with a mouse click', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({ version: 2, system: { lang: 'en' }, gabor: { timerLimitMinutes: 1 } }),
            );
        });
        await page.goto('/?mode=synoptophore');

        await expect(container(page)).toHaveAttribute('data-app-mode', 'synoptophore');
        await expect(start(page)).toHaveText(/Start Alignment/);

        // The timer is controlled explicitly from the top-bar capsule: start it first.
        await page.click('#btn-timer-toggle');
        await start(page).click({ force: true });
        await expect(start(page)).toHaveText(/Lock Fusion/, { timeout: 3000 });

        // The fatigue timer closes the block from the live `aligning` phase and shows
        // the Pomodoro alert at once (`main:src/app.ts`).
        await page.clock.fastForward(61_000);
        await expect(container(page)).toHaveAttribute('data-session-completed', 'true');
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
        await expect(start(page)).toHaveText(/Reset Session/);
        await page.click('#btn-close-custom-alert');
        await expect(page.locator('#custom-alert-modal')).not.toHaveClass(/modal-open/);

        // The timer closes on the resting frame: the completed curtain covers the arena,
        // the shell is not paused, and no PAUSED watermark is painted over it.
        await expect(container(page)).toHaveAttribute('data-curtain-active', 'true');
        await expect(container(page)).toHaveAttribute('data-paused', 'false');
        await expect(page.locator('#pause-watermark')).not.toHaveClass(/active/);

        // Muting writes the settings and repaints the arena. A block the timer closed
        // mid-phase must repaint its resting state, not revive the dead `aligning` frame.
        await page.keyboard.press('m');
        await page.waitForTimeout(300);
        expect(await paintedPixels(page)).toBe(0);

        // A tap on the synoptophore surface is a no-op in every session state. On a
        // completed block it must not fall through to the primary action and reset it.
        await page.locator('#container').click({ position: { x: 20, y: 20 }, force: true });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'true');

        // The reset is a real click. `force` skips the endless `victory-pulse`
        // stability wait, but the event only reaches the button when the paused dock
        // is not swallowing it (`pointer-events: none`).
        await page.click('#btn-start', { force: true });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await expect(start(page)).toHaveText(/Start Alignment/);
        await expect(container(page)).toHaveAttribute('data-paused', 'false');

        // The reset also resumed the runtime: a second click starts a fresh run.
        await page.click('#btn-start', { force: true });
        await expect(start(page)).toHaveText(/Lock Fusion/, { timeout: 3000 });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
    });

    test('shows timer control captions in the status hint line instead of native tooltips', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({ version: 2, system: { lang: 'en' }, gabor: { timerLimitMinutes: 2 } }),
            );
        });
        await page.goto('/');

        const toggle = page.locator('#btn-timer-toggle');
        const reset = page.locator('#btn-timer-reset');
        const hint = page.locator('#status-hint');
        const bar = page.locator('#mode-status-bar');

        expect(await toggle.getAttribute('title')).toBeNull();
        expect(await reset.getAttribute('title')).toBeNull();

        await toggle.hover();
        await expect(bar).toHaveClass(/hint-mode/);
        await expect(hint).toHaveText('Start timer');

        await reset.hover();
        await expect(hint).toHaveText('Reset timer');

        await page.mouse.move(2, 2);
        await expect(bar).not.toHaveClass(/hint-mode/);

        await toggle.focus();
        await expect(hint).toHaveText('Start timer');
    });

    test('the top-bar timer capsule starts, pauses and resets from its round controls', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({ version: 2, system: { lang: 'en' }, gabor: { timerLimitMinutes: 2 } }),
            );
        });
        await page.goto('/');
        await page.clock.runFor(200);

        const capsule = page.locator('#timer-capsule');
        const toggle = page.locator('#btn-timer-toggle');
        const reset = page.locator('#btn-timer-reset');
        await expect(capsule).toContainText('02:00');
        await expect(capsule).not.toHaveClass(/timer-capsule--active/);
        await expect(toggle).toHaveAttribute('aria-label', 'Start timer');

        await toggle.click();
        await expect(capsule).toHaveClass(/timer-capsule--active/);
        await expect(toggle).toHaveAttribute('aria-label', 'Pause timer');
        await page.clock.runFor(3000);
        await expect(capsule).toContainText('01:57');

        await toggle.click();
        await expect(capsule).not.toHaveClass(/timer-capsule--active/);
        await expect(toggle).toHaveAttribute('aria-label', 'Resume timer');
        await page.clock.runFor(5000);
        await expect(capsule).toContainText('01:57');

        await toggle.click();
        await page.clock.runFor(1000);
        await expect(capsule).toContainText('01:56');
        await reset.click();
        await expect(capsule).toContainText('02:00');
        await expect(capsule).not.toHaveClass(/timer-capsule--active/);
        await expect(toggle).toHaveAttribute('aria-label', 'Start timer');
    });
});
