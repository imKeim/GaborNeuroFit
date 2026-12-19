import { test, expect, type Page } from '@playwright/test';

/**
 * Acceptance: the top-bar Pomodoro capsule is an independent focus timer.
 * Winning or resetting a block, switching mode or playing a trial must not
 * reset or stop it; only its own controls, a duration change and expiry do.
 */
test.describe('Pomodoro continuity across training blocks', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'the clock checks run on Chromium');

    type Mode = 'gabor' | 'rds' | 'synoptophore';

    const capsule = (page: Page) => page.locator('#timer-capsule');
    const toggle = (page: Page) => page.locator('#btn-timer-toggle');
    const reset = (page: Page) => page.locator('#btn-timer-reset');
    const readout = (page: Page) => page.locator('.timer-capsule__readout');
    const container = (page: Page) => page.locator('#container');
    const start = (page: Page) => page.locator('#btn-start');

    async function boot(page: Page, mode: Mode, overrides: Record<string, unknown> = {}): Promise<void> {
        await page.clock.install();
        await page.addInitScript(
            ({ mode: seedMode, overrides: extra }) => {
                const base = {
                    version: 2,
                    system: { lang: 'en', mode: seedMode },
                    gabor: { timerLimitMinutes: 1 },
                    rds: {},
                    synop: {},
                } as Record<string, unknown>;
                for (const [section, value] of Object.entries(extra)) {
                    const target = (base[section] ?? {}) as Record<string, unknown>;
                    base[section] = { ...target, ...(value as Record<string, unknown>) };
                }
                localStorage.setItem('gnf.settings.v2', JSON.stringify(base));
            },
            { mode, overrides }
        );
        await page.goto(`/?mode=${mode}`);
        await page.clock.runFor(200);
    }

    async function remainingSeconds(page: Page): Promise<number> {
        const label = (await readout(page).getAttribute('aria-label')) ?? '';
        const match = /(\d{2}):(\d{2})/.exec(label);
        if (!match) throw new Error(`unexpected timer readout: ${label}`);
        return Number(match[1]) * 60 + Number(match[2]);
    }

    test('Gabor: a trial, the daily limit and Reset Session keep the timer running', async ({ page }) => {
        await boot(page, 'gabor', { gabor: { sessionLimit: 1, autoAdvance: false } });
        await toggle(page).click();
        await expect(capsule(page)).toHaveClass(/timer-capsule--active/);
        await page.clock.runFor(2000);
        expect(await remainingSeconds(page)).toBe(58);

        await start(page).click({ force: true });
        await page.clock.runFor(500);
        await page.click('#btn-left');
        await page.clock.runFor(500);
        await expect(start(page)).toHaveText(/Reset Session/);
        expect(await remainingSeconds(page)).toBe(57);

        await start(page).click({ force: true });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await expect(capsule(page)).toHaveClass(/timer-capsule--active/);
        await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
        expect(await remainingSeconds(page)).toBe(57);

        await page.clock.runFor(1000);
        expect(await remainingSeconds(page)).toBe(56);

        await reset(page).click();
        await expect(capsule(page)).not.toHaveClass(/timer-capsule--active/);
        expect(await remainingSeconds(page)).toBe(60);
        await expect(toggle(page)).toHaveAttribute('aria-label', 'Start timer');
    });

    test('RDS: a trial, the daily limit and Reset Session keep the timer running', async ({ page }) => {
        await boot(page, 'rds', { rds: { sessionLimit: 1, autoAdvance: false } });
        await toggle(page).click();
        await expect(capsule(page)).toHaveClass(/timer-capsule--active/);
        await page.clock.runFor(2000);
        expect(await remainingSeconds(page)).toBe(58);

        await start(page).click({ force: true });
        await page.clock.runFor(200);
        await page.click('#btn-left');
        await page.clock.runFor(300);
        await expect(start(page)).toHaveText(/Reset Session/);
        expect(await remainingSeconds(page)).toBe(58);

        await start(page).click({ force: true });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await expect(capsule(page)).toHaveClass(/timer-capsule--active/);
        await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
        expect(await remainingSeconds(page)).toBe(58);

        await page.clock.runFor(1000);
        expect(await remainingSeconds(page)).toBe(57);
    });

    test('synoptophore: a won alignment and Reset Session keep the timer running', async ({ page }) => {
        await boot(page, 'synoptophore', { synop: { pullSpeed: 1000 } });
        await toggle(page).click();
        await expect(capsule(page)).toHaveClass(/timer-capsule--active/);
        await page.clock.runFor(2000);
        expect(await remainingSeconds(page)).toBe(58);

        await start(page).click({ force: true });
        await expect(start(page)).toHaveText(/Lock Fusion/);
        for (let press = 0; press < 3; press += 1) await page.keyboard.press('ArrowRight');
        await expect(page.locator('#badge-prism-x')).toContainText('+3px');
        await start(page).click({ force: true });
        await page.clock.runFor(3100);
        await expect(start(page)).toHaveText(/Reset Session/);
        expect(await remainingSeconds(page)).toBe(55);

        await start(page).click({ force: true });
        await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
        await expect(capsule(page)).toHaveClass(/timer-capsule--active/);
        await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
        expect(await remainingSeconds(page)).toBe(55);

        await page.clock.runFor(1000);
        expect(await remainingSeconds(page)).toBe(54);
    });

    test('switching modes through the settings sheet keeps the timer active and its remainder', async ({ page }) => {
        await boot(page, 'gabor');
        await toggle(page).click();
        await expect(capsule(page)).toHaveClass(/timer-capsule--active/);
        await page.clock.runFor(3000);
        expect(await remainingSeconds(page)).toBe(57);

        await page.click('#btn-settings');
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);
        // A paused shell freezes the countdown, but does not reset it.
        await page.clock.runFor(1000);
        expect(await remainingSeconds(page)).toBe(57);
        await page.click('#settings-tab-rds');
        await expect(container(page)).toHaveAttribute('data-app-mode', 'rds');
        await page.clock.runFor(1000);
        expect(await remainingSeconds(page)).toBe(57);
        await page.click('#btn-close-settings');
        await page.clock.runFor(2000);
        expect(await remainingSeconds(page)).toBe(55);
        await expect(capsule(page)).toHaveClass(/timer-capsule--active/);

        await page.click('#btn-settings');
        await page.click('#settings-tab-synop');
        await expect(container(page)).toHaveAttribute('data-app-mode', 'synoptophore');
        await page.clock.runFor(1000);
        expect(await remainingSeconds(page)).toBe(55);
        await page.click('#btn-close-settings');
        await page.clock.runFor(2000);
        expect(await remainingSeconds(page)).toBe(53);
        await expect(capsule(page)).toHaveClass(/timer-capsule--active/);
        await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
    });

    for (const mode of ['gabor', 'rds'] as const) {
        test(`${mode}: expiry alerts, Reset Session leaves 00:00 and play starts a full cycle`, async ({ page }) => {
            await boot(page, mode);
            await toggle(page).click();
            await start(page).click({ force: true });
            await page.clock.runFor(500);

            await page.clock.fastForward(60_000);
            await expect(container(page)).toHaveAttribute('data-session-completed', 'true');
            await expect(container(page)).toHaveAttribute('data-paused', 'false');
            await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
            await expect(page.locator('#btn-close-custom-alert')).toBeVisible();
            await expect(capsule(page)).toContainText('00:00');
            await expect(capsule(page)).not.toHaveClass(/timer-capsule--active/);
            await expect(toggle(page)).toHaveAttribute('aria-label', 'Restart timer');

            await page.click('#btn-close-custom-alert');
            await expect(page.locator('#custom-alert-modal')).not.toHaveClass(/modal-open/);
            // The stop-cock keeps the block closed until Reset Session clears every counter.
            await expect(start(page)).toHaveText(/Reset Session/);
            await start(page).click({ force: true });
            await expect(container(page)).toHaveAttribute('data-session-completed', 'false');
            await expect(start(page)).toHaveText(mode === 'gabor' ? /Start Flash/ : /Start Stereogram/);
            await expect(capsule(page)).toContainText('00:00');
            await expect(capsule(page)).not.toHaveClass(/timer-capsule--active/);

            await toggle(page).click();
            await expect(capsule(page)).toHaveClass(/timer-capsule--active/);
            expect(await remainingSeconds(page)).toBe(60);
            await page.clock.runFor(1000);
            expect(await remainingSeconds(page)).toBe(59);
        });
    }
});
