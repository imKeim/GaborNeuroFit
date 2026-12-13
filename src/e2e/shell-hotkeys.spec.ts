import { test, expect, type Page } from '@playwright/test';

/**
 * Panel hotkeys of the shell: `h`, `c` and `,` open the three top-bar sheets on
 * both layouts, Escape closes the sheet they opened, and a panel whose HUD action
 * is disabled stays shut — the keyboard never reaches behind a greyed button.
 */
const PANELS = [
    { panel: 'info', en: 'h', ru: 'р', code: 'KeyH', vkey: 72, modal: '#info-modal', button: '#btn-info' },
    { panel: 'stats', en: 'c', ru: 'с', code: 'KeyC', vkey: 67, modal: '#stats-modal', button: '#btn-stats' },
    { panel: 'settings', en: ',', ru: 'б', code: 'Comma', vkey: 188, modal: '#settings-modal', button: '#btn-settings' },
] as const;

/**
 * A real key on a Russian layout: the browser reports the Cyrillic character as
 * `key` while `code` stays the physical key. Playwright's `keyboard.press` only
 * accepts its own key names, so the RU pass goes through CDP input.
 */
async function pressPhysical(
    page: Page,
    stroke: { key: string; code: string; vkey: number },
): Promise<void> {
    const cdp = await page.context().newCDPSession(page);
    const base = {
        key: stroke.key,
        code: stroke.code,
        windowsVirtualKeyCode: stroke.vkey,
        nativeVirtualKeyCode: stroke.vkey,
    };
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text: stroke.key });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await cdp.detach();
}

const isOpen = (page: Page, modal: string) => expect(page.locator(modal)).toHaveClass(/modal-open/);
const isClosed = (page: Page, modal: string) => expect(page.locator(modal)).not.toHaveClass(/modal-open/);

test.describe('panel hotkeys', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'keyboard layout checks run on Chromium');

    test('h, c and , open the three sheets on both layouts and Escape closes them', async ({ page }) => {
        await page.goto('/');

        for (const item of PANELS) {
            await page.keyboard.press(item.en);
            await isOpen(page, item.modal);

            await page.keyboard.press('Escape');
            await isClosed(page, item.modal);

            await pressPhysical(page, { key: item.ru, code: item.code, vkey: item.vkey });
            await isOpen(page, item.modal);

            await page.keyboard.press('Escape');
            await isClosed(page, item.modal);
        }

        // `s` belongs to the synoptophore movement; in the Gabor idle it is inert.
        await page.keyboard.press('s');
        await isClosed(page, '#stats-modal');
    });

    test('a panel key toggles its sheet and another key switches in place', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'false');

        await page.keyboard.press('h');
        await isOpen(page, '#info-modal');
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'true');

        // A different panel key switches the sheet in place and keeps the sheet's pause.
        await page.keyboard.press('c');
        await isClosed(page, '#info-modal');
        await isOpen(page, '#stats-modal');
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'true');

        // The same key again closes the sheet it opened and restores the run once.
        await page.keyboard.press('c');
        await isClosed(page, '#stats-modal');
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'false');
    });

    test('switching sheets keeps a session that was already paused paused', async ({ page }) => {
        await page.goto('/');

        // The clinician pauses first, then opens the dashboard and switches sheets.
        await page.keyboard.press('p');
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'true');

        await page.keyboard.press('h');
        await isOpen(page, '#info-modal');
        await page.keyboard.press(',');
        await isClosed(page, '#info-modal');
        await isOpen(page, '#settings-modal');

        // Closing the last sheet must not resume a run the pause had stopped.
        await page.keyboard.press(',');
        await isClosed(page, '#settings-modal');
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'true');
        await expect(page.locator('#pause-watermark')).toHaveClass(/active/);
    });

    test('closing a sheet restarts the running trial loop', async ({ page }) => {
        // A sheet stops the arena RAF loop. Closing it used to resume the machine but
        // not the loop, so the stereogram froze under a "trial is running" label.
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({ version: 2, rds: { autoAdvance: false } }));
        });
        await page.goto('/?mode=rds');

        await page.locator('#btn-start').click({ force: true });
        await expect(page.locator('#container')).toHaveAttribute('data-cross-state', 'white-halo', { timeout: 3000 });

        const frame = (): Promise<string> =>
            page.evaluate(() => (document.getElementById('overlayCanvas') as HTMLCanvasElement).toDataURL());

        const boiling = async (): Promise<boolean> => {
            const first = await frame();
            await page.waitForTimeout(300);
            return (await frame()) !== first;
        };

        expect(await boiling()).toBe(true);

        await page.keyboard.press(',');
        await isOpen(page, '#settings-modal');
        expect(await boiling()).toBe(false);

        await page.keyboard.press(',');
        await isClosed(page, '#settings-modal');

        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'false');
        await expect(page.locator('#btn-start')).toHaveText(/Stereogram in Progress/);
        expect(await boiling()).toBe(true);
    });

    test('a blocked panel stays shut on the keyboard', async ({ page }) => {
        // One attempt ends the run: the top bar locks, so all three HUD actions are
        // disabled without any overlay on screen.
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({ version: 2, gabor: { sessionLimit: 1 } }));
        });
        await page.goto('/');

        await page.locator('#btn-start').click({ force: true });
        await expect(page.locator('#btn-start')).toHaveText(/Re-Flash/, { timeout: 3000 });
        await page.click('#btn-left');
        await expect(page.locator('#container')).toHaveAttribute('data-session-completed', 'true', { timeout: 3000 });

        // The award dialog owns the screen; close it so the lock, not the overlay, is tested.
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/, { timeout: 3000 });
        await page.click('#btn-close-custom-alert');
        await expect(page.locator('#custom-alert-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#btn-stats')).toBeDisabled();

        await page.keyboard.press('c');
        await isClosed(page, '#stats-modal');

        await page.keyboard.press(',');
        await isClosed(page, '#settings-modal');

        // Reset restores the run and the keys come back with the buttons.
        await page.locator('#btn-start').click({ force: true });
        await expect(page.locator('#container')).toHaveAttribute('data-session-completed', 'false');
        await page.keyboard.press('c');
        await isOpen(page, '#stats-modal');
    });
});
