import { test, expect, type Page } from '@playwright/test';

/**
 * Task 3 acceptance: the restored settings sheet opens over the paused shell,
 * edits the live settings tree through the legacy pills, keeps the modality and
 * the language across reloads, and closes through the legacy OK button.
 */
const openSheet = (page: Page) => page.click('#btn-settings');
const activePill = (page: Page, group: string, value: string) =>
    page.locator(`#${group} .pill-btn[data-value="${value}"]`);

test.describe('reactive shell: legacy settings sheet', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'canvas shell verification runs on Chromium');

    test('opens the sheet over a paused session and closes with OK', async ({ page }) => {
        await page.goto('/');

        await openSheet(page);
        await expect(page.locator('#settings-modal')).toBeVisible();
        await expect(page.locator('#settingsTitle')).toHaveText('Configuration Panel');
        await expect(page.locator('body')).toHaveClass(/modal-is-open/);
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'true');

        await page.click('#btn-close-settings');
        await expect(page.locator('#settings-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#settings-modal')).toBeHidden();
        await expect(page.locator('body')).not.toHaveClass(/modal-is-open/);
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'false');
    });

    test('boots into RDS and the synoptophore without clearing the 3D flag', async ({ page }) => {
        // `main:loadSettings` restores the Gabor template only on the Gabor branch;
        // booting into a 3D module must not flip `anaglyph` off behind the card.
        for (const mode of ['rds', 'synoptophore']) {
            await page.goto(`/?mode=${mode}`);
            await openSheet(page);

            await expect(activePill(page, 'select-anaglyph', 'true')).toHaveClass(/active/);
            await expect(activePill(page, 'select-anaglyph', 'false')).not.toHaveClass(/active/);
            // The stored card is untouched: it is not the Gabor branch.
            await expect(
                page.locator('#select-preset-mode .preset-card[data-value="occlusion"]')
            ).toHaveClass(/active/);
        }
    });

    test('switches the interface language live and keeps it after reload', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        await activePill(page, 'select-lang', 'ru').click();
        await expect(page.locator('#settingsTitle')).toHaveText('Панель настроек');
        await expect(activePill(page, 'select-lang', 'ru')).toHaveClass(/active/);
        await expect(activePill(page, 'select-lang', 'en')).not.toHaveClass(/active/);

        await page.click('#btn-close-settings');
        await expect(page.locator('#btn-start')).toHaveText(/Старт/);

        await page.reload();
        await openSheet(page);
        await expect(page.locator('#settingsTitle')).toHaveText('Панель настроек');
        await expect(activePill(page, 'select-lang', 'ru')).toHaveClass(/active/);
    });

    test('binds the limit, timer and mono-audio pills to the settings tree', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        await activePill(page, 'select-session-limit', '40').click();
        await expect(activePill(page, 'select-session-limit', '40')).toHaveClass(/active/);
        await expect(activePill(page, 'select-session-limit', '80')).not.toHaveClass(/active/);

        await activePill(page, 'select-timer-limit', '5').click();
        await expect(activePill(page, 'select-timer-limit', '5')).toHaveClass(/active/);

        await activePill(page, 'select-mono-audio', 'true').click();
        await expect(activePill(page, 'select-mono-audio', 'true')).toHaveClass(/active/);

        await page.click('#btn-close-settings');
        await page.reload();
        await openSheet(page);

        await expect(activePill(page, 'select-session-limit', '40')).toHaveClass(/active/);
        await expect(activePill(page, 'select-timer-limit', '5')).toHaveClass(/active/);
        await expect(activePill(page, 'select-mono-audio', 'true')).toHaveClass(/active/);
    });

    test('switches the live stages from the settings pills', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        await activePill(page, 'select-start-level', '3').click();
        await expect(page.locator('#current-level')).toHaveText('3');
        await expect(page.locator('#container')).toHaveAttribute('data-level', '3');

        await page.click('#settings-tab-rds');
        await activePill(page, 'select-rds-start-disparity', '2').click();
        await expect(page.locator('#badge-rds-level')).toContainText('4/5');
        await expect(page.locator('#container')).toHaveAttribute('data-level', '4');
    });

    test('applies a clinical preset to the dependent Gabor rows', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        const preset = page.locator('#select-preset-mode .preset-card[data-value="flicker"]');
        await preset.click();
        await expect(preset).toHaveClass(/active/);
        await expect(preset).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#select-preset-mode .preset-card[data-value="occlusion"]')).toHaveAttribute(
            'aria-pressed',
            'false'
        );

        await expect(page.locator('#select-static .pill-btn[data-value="true"]')).toHaveClass(/active/);
        await expect(page.locator('#select-flicker .pill-btn[data-value="true"]')).toHaveClass(/active/);
        await expect(page.locator('#select-flash-duration .pill-btn[data-value="adaptive"]')).toHaveClass(/active/);
        await expect(page.locator('#select-stage-advance .pill-btn[data-value="true"]')).toHaveClass(/active/);
    });

    test('turns Flicker off together with Static', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#accordion-header-2');

        const staticOn = page.locator('#select-static .pill-btn[data-value="true"]');
        const staticOff = page.locator('#select-static .pill-btn[data-value="false"]');
        const flickerOn = page.locator('#select-flicker .pill-btn[data-value="true"]');
        const flickerOff = page.locator('#select-flicker .pill-btn[data-value="false"]');

        // Flicker needs a permanent patch first: the row is inert until Static is on.
        await staticOn.click();
        await expect(page.locator('#row-flicker')).toHaveCSS('opacity', '1');
        await flickerOn.click();
        await expect(flickerOn).toHaveClass(/active/);

        await staticOff.click();
        await expect(staticOff).toHaveClass(/active/);
        await expect(flickerOff).toHaveClass(/active/);
        await expect(flickerOn).not.toHaveClass(/active/);
        await expect(page.locator('#row-flicker')).toHaveCSS('opacity', '0.5');
    });

    test('moves the preset highlight to custom after a manual edit', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#accordion-header-2');

        const occlusion = page.locator('#select-preset-mode .preset-card[data-value="occlusion"]');
        const custom = page.locator('#select-preset-mode .preset-card[data-value="custom"]');
        await expect(occlusion).toHaveClass(/active/);

        await page.locator('#select-flash-duration .pill-btn[data-value="350"]').click();

        await expect(custom).toHaveClass(/active/);
        await expect(custom).toHaveAttribute('aria-pressed', 'true');
        await expect(occlusion).not.toHaveClass(/active/);
        await expect(occlusion).toHaveAttribute('aria-pressed', 'false');
    });

    test('leaves manual edits intact when the active preset card is clicked', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#accordion-header-2');

        const custom = page.locator('#select-preset-mode .preset-card[data-value="custom"]');
        const flash350 = page.locator('#select-flash-duration .pill-btn[data-value="350"]');
        const staticOff = page.locator('#select-static .pill-btn[data-value="false"]');

        await flash350.click();
        await expect(custom).toHaveClass(/active/);

        // The card is already active, so the click must be inert: no template re-apply.
        await custom.click();
        await expect(custom).toHaveClass(/active/);
        await expect(flash350).toHaveClass(/active/);
        await expect(staticOff).toHaveClass(/active/);
    });

    test('dims and disables the flicker row until the patch is static', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#accordion-header-2');

        const row = page.locator('#row-flicker');
        const flickerOn = page.locator('#select-flicker .pill-btn[data-value="true"]');
        const flickerOff = page.locator('#select-flicker .pill-btn[data-value="false"]');

        // Dimmed, not removed: a hidden row would still report opacity 0.5 and a
        // `disabled` attribute, so visibility is what proves the legacy dimming.
        await expect(row).toBeVisible();
        await expect(row).toHaveCSS('opacity', '0.5');
        await expect(flickerOn).toBeDisabled();
        await expect(flickerOff).toBeDisabled();

        await page.locator('#select-static .pill-btn[data-value="true"]').click();
        await expect(row).toHaveCSS('opacity', '1');
        await expect(flickerOn).toBeEnabled();
        await expect(flickerOff).toBeEnabled();
    });

    test('keeps the highlight on custom when a manual edit is undone', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#accordion-header-2');

        const blitz = page.locator('#select-preset-mode .preset-card[data-value="blitz"]');
        const custom = page.locator('#select-preset-mode .preset-card[data-value="custom"]');
        const flash = (value: string) => page.locator(`#select-flash-duration .pill-btn[data-value="${value}"]`);

        await blitz.click();
        await expect(blitz).toHaveClass(/active/);

        // Any deviation moves the highlight to custom...
        await flash('350').click();
        await expect(custom).toHaveClass(/active/);

        // ...and `main` re-detects only while `presetMode !== 'custom'`, so putting
        // every flag back by hand does not resurrect the template highlight.
        await flash('100').click();
        await expect(custom).toHaveClass(/active/);
        await expect(blitz).not.toHaveClass(/active/);
    });

    test('keeps the occlusion card after a non-template change such as the session limit', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        const occlusion = page.locator('#select-preset-mode .preset-card[data-value="occlusion"]');
        const custom = page.locator('#select-preset-mode .preset-card[data-value="custom"]');
        await expect(occlusion).toHaveClass(/active/);

        // The session limit is not a template field, so the card must not move.
        await activePill(page, 'select-session-limit', '40').click();
        await expect(activePill(page, 'select-session-limit', '40')).toHaveClass(/active/);
        await expect(occlusion).toHaveClass(/active/);
        await expect(custom).not.toHaveClass(/active/);
    });

    test('re-applies the occlusion template when Gabor becomes active again', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        const occlusion = page.locator('#select-preset-mode .preset-card[data-value="occlusion"]');
        const custom = page.locator('#select-preset-mode .preset-card[data-value="custom"]');
        /** `hardware.anaglyph` has no pill before Task 6, so the persisted tree is the witness. */
        const storedAnaglyph = () =>
            page.evaluate(
                () => (JSON.parse(localStorage.getItem('gnf.settings.v2') ?? '{}') as { hardware?: { anaglyph?: boolean } })
                    .hardware?.anaglyph,
            );

        await page.click('#settings-tab-rds');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'rds');
        // Entering RDS pins the 3D mode...
        await expect.poll(storedAnaglyph).toBe(true);

        await page.click('#settings-tab-gabor');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'gabor');
        // ...and the occlusion template owns that flag, so the return clears it.
        await expect.poll(storedAnaglyph).toBe(false);
        await expect(occlusion).toHaveClass(/active/);
        await expect(custom).not.toHaveClass(/active/);

        // Observable consequence: the next manual edit no longer falls out of the preset.
        await activePill(page, 'select-session-limit', '40').click();
        await expect(occlusion).toHaveClass(/active/);
    });

    test('keeps a custom preset across mode switches', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        const occlusion = page.locator('#select-preset-mode .preset-card[data-value="occlusion"]');
        const custom = page.locator('#select-preset-mode .preset-card[data-value="custom"]');
        await custom.click();
        await expect(custom).toHaveClass(/active/);

        await page.click('#settings-tab-rds');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'rds');
        await page.click('#settings-tab-gabor');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'gabor');

        await expect(custom).toHaveClass(/active/);
        await expect(custom).toHaveAttribute('aria-pressed', 'true');
        await expect(occlusion).not.toHaveClass(/active/);
    });

    test('arms the crowding rows only while crowding is on', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#accordion-header-3');

        const dependentRows = ['row-crowding-mode', 'row-flanker-distance', 'row-orthogonal', 'row-dynamic'];
        const crowdingOn = activePill(page, 'select-crowding', 'true');
        const crowdingOff = activePill(page, 'select-crowding', 'false');
        const horizontal = page.locator('#select-crowding-mode .pill-btn[data-value="horizontal"]');
        const far = page.locator('#select-flanker-distance .pill-btn[data-value="4"]');
        const orthogonalOn = page.locator('#select-orthogonal-flankers .pill-btn[data-value="true"]');
        const dynamicOn = page.locator('#select-dynamic-flankers .pill-btn[data-value="true"]');

        // `main:src/controller/settings.ts → disableRow`: the dependent rows are dimmed
        // and inert, not removed — exactly as the reference renders them. A row hidden
        // with `display: none` still reports opacity 0.5 and disabled buttons, so every
        // dim-state check starts with visibility.
        for (const row of dependentRows) {
            const locator = page.locator(`#${row}`);
            await expect(locator).toBeVisible();
            await expect(locator).toHaveCSS('opacity', '0.5');
        }
        await expect(horizontal).toBeDisabled();
        await expect(far).toBeDisabled();
        await expect(orthogonalOn).toBeDisabled();
        await expect(dynamicOn).toBeDisabled();

        await crowdingOn.click();
        await expect(crowdingOn).toHaveClass(/active/);
        for (const row of dependentRows) {
            const locator = page.locator(`#${row}`);
            await expect(locator).toBeVisible();
            await expect(locator).toHaveCSS('opacity', '1');
        }
        await expect(horizontal).toBeEnabled();
        await expect(far).toBeEnabled();
        await expect(orthogonalOn).toBeEnabled();
        await expect(dynamicOn).toBeEnabled();

        await horizontal.click();
        await expect(horizontal).toHaveClass(/active/);
        await dynamicOn.click();
        await expect(dynamicOn).toHaveClass(/active/);

        await crowdingOff.click();
        await expect(crowdingOff).toHaveClass(/active/);
        await expect(page.locator('#row-crowding-mode')).toBeVisible();
        await expect(page.locator('#row-crowding-mode')).toHaveCSS('opacity', '0.5');
        await expect(horizontal).toBeDisabled();
        // `resolveConflicts` also drops the flanker sub-flags with crowding.
        await expect(page.locator('#select-orthogonal-flankers .pill-btn[data-value="false"]')).toHaveClass(/active/);
        await expect(page.locator('#select-dynamic-flankers .pill-btn[data-value="false"]')).toHaveClass(/active/);
    });

    test('keeps peripheral capture and crowding mutually exclusive', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#accordion-header-3');

        const peripheralOn = activePill(page, 'select-peripheral', 'true');
        const peripheralOff = activePill(page, 'select-peripheral', 'false');
        const crowdingOn = activePill(page, 'select-crowding', 'true');
        const crowdingOff = activePill(page, 'select-crowding', 'false');

        await peripheralOn.click();
        await expect(peripheralOn).toHaveClass(/active/);
        await expect(crowdingOff).toHaveClass(/active/);
        await expect(crowdingOn).not.toHaveClass(/active/);
        await expect(page.locator('#row-crowding-mode')).toHaveCSS('opacity', '0.5');

        await crowdingOn.click();
        await expect(crowdingOn).toHaveClass(/active/);
        await expect(peripheralOff).toHaveClass(/active/);
        await expect(peripheralOn).not.toHaveClass(/active/);
        await expect(page.locator('#row-crowding-mode')).toHaveCSS('opacity', '1');

        await peripheralOn.click();
        await expect(peripheralOn).toHaveClass(/active/);
        await expect(crowdingOff).toHaveClass(/active/);
    });

    test('moves the preset card when the flanker distance leaves the template', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        const binocular = page.locator('#select-preset-mode .preset-card[data-value="binocular"]');
        const custom = page.locator('#select-preset-mode .preset-card[data-value="custom"]');
        await binocular.click();
        await expect(binocular).toHaveClass(/active/);
        await page.click('#accordion-header-3');

        // The binocular template ships crowding on a 2x gap.
        await expect(activePill(page, 'select-crowding', 'true')).toHaveClass(/active/);
        await expect(activePill(page, 'select-flanker-distance', '2')).toHaveClass(/active/);

        const far = page.locator('#select-flanker-distance .pill-btn[data-value="4"]');
        await far.click();
        await expect(far).toHaveClass(/active/);
        await expect(custom).toHaveClass(/active/);
        await expect(custom).toHaveAttribute('aria-pressed', 'true');
        await expect(binocular).not.toHaveClass(/active/);

        // The highlight already sits on custom, so 2x does not resurrect the template.
        await page.locator('#select-flanker-distance .pill-btn[data-value="2"]').click();
        await expect(custom).toHaveClass(/active/);
        await expect(binocular).not.toHaveClass(/active/);
    });

    test('binds the gabor complexity pills and drops the preset to custom', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#accordion-header-3');

        const occlusion = page.locator('#select-preset-mode .preset-card[data-value="occlusion"]');
        const custom = page.locator('#select-preset-mode .preset-card[data-value="custom"]');
        await expect(occlusion).toHaveClass(/active/);

        const flags: Array<[string, string]> = [
            ['select-permanent-cross', 'true'],
            ['select-low-contrast', 'true'],
            ['select-dynamic-level-drift', 'true'],
            ['select-density-variance', 'true'],
            ['select-shape-variance', 'true'],
        ];
        for (const [group, value] of flags) {
            const pill = activePill(page, group, value);
            await pill.click();
            await expect(pill).toHaveClass(/active/);
            await expect(activePill(page, group, 'false')).not.toHaveClass(/active/);
        }

        // Every one of them is a detection field, so the card leaves occlusion.
        await expect(custom).toHaveClass(/active/);
        await expect(occlusion).not.toHaveClass(/active/);
    });

    test('binds the synoptophore pills and keeps them after reload', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#settings-tab-synop');

        const pullSpeed = activePill(page, 'select-pull-speed', '1500');
        await pullSpeed.click();
        await expect(pullSpeed).toHaveClass(/active/);
        await expect(activePill(page, 'select-pull-speed', '2500')).not.toHaveClass(/active/);

        await activePill(page, 'select-target-type', 'cross-square').click();
        await expect(activePill(page, 'select-target-type', 'cross-square')).toHaveClass(/active/);
        await activePill(page, 'select-target-size', '45').click();
        await expect(activePill(page, 'select-target-size', '45')).toHaveClass(/active/);

        await page.click('#accordion-header-5');
        await expect(page.locator('#accordion-content-5')).toBeVisible();

        const lazyOn = activePill(page, 'select-synop-lazy-grid', 'true');
        await lazyOn.click();
        await expect(lazyOn).toHaveClass(/active/);
        await expect(activePill(page, 'select-synop-lazy-grid', 'false')).not.toHaveClass(/active/);
        await activePill(page, 'select-synop-strong-grid', 'true').click();
        await activePill(page, 'select-synop-flicker', 'true').click();

        // Only one axis may be locked, and the click that came last wins:
        // horizontal on, then vertical on — horizontal drops to Off.
        await activePill(page, 'select-synop-lock-x', 'true').click();
        await expect(activePill(page, 'select-synop-lock-x', 'true')).toHaveClass(/active/);
        await activePill(page, 'select-synop-lock-y', 'true').click();
        await expect(activePill(page, 'select-synop-lock-y', 'true')).toHaveClass(/active/);
        await expect(activePill(page, 'select-synop-lock-x', 'false')).toHaveClass(/active/);

        // And the other direction: with the vertical lock on, horizontal wins.
        await activePill(page, 'select-synop-lock-x', 'true').click();
        await expect(activePill(page, 'select-synop-lock-x', 'true')).toHaveClass(/active/);
        await expect(activePill(page, 'select-synop-lock-y', 'false')).toHaveClass(/active/);

        // Leave the vertical lock on for the reload check.
        await activePill(page, 'select-synop-lock-y', 'true').click();
        await expect(activePill(page, 'select-synop-lock-y', 'true')).toHaveClass(/active/);
        await expect(activePill(page, 'select-synop-lock-x', 'false')).toHaveClass(/active/);

        await page.click('#btn-close-settings');
        await page.reload();
        await openSheet(page);
        await page.click('#settings-tab-synop');

        await expect(activePill(page, 'select-pull-speed', '1500')).toHaveClass(/active/);
        await expect(activePill(page, 'select-target-type', 'cross-square')).toHaveClass(/active/);
        await expect(activePill(page, 'select-target-size', '45')).toHaveClass(/active/);

        await page.click('#accordion-header-5');
        await expect(activePill(page, 'select-synop-lazy-grid', 'true')).toHaveClass(/active/);
        await expect(activePill(page, 'select-synop-strong-grid', 'true')).toHaveClass(/active/);
        await expect(activePill(page, 'select-synop-flicker', 'true')).toHaveClass(/active/);
        await expect(activePill(page, 'select-synop-lock-y', 'true')).toHaveClass(/active/);
        await expect(activePill(page, 'select-synop-lock-x', 'false')).toHaveClass(/active/);
    });

    test('binds the stereogram pills and keeps them after reload', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#settings-tab-rds');

        await activePill(page, 'select-rds-start-disparity', '2').click();
        await expect(activePill(page, 'select-rds-start-disparity', '2')).toHaveClass(/active/);
        await activePill(page, 'select-rds-dot-size', '6').click();
        await expect(activePill(page, 'select-rds-dot-size', '6')).toHaveClass(/active/);
        await activePill(page, 'select-rds-density', '0.65').click();
        await expect(activePill(page, 'select-rds-density', '0.65')).toHaveClass(/active/);
        await activePill(page, 'select-rds-autonext', 'false').click();
        await expect(activePill(page, 'select-rds-autonext', 'false')).toHaveClass(/active/);

        await page.click('#accordion-header-6');
        await expect(page.locator('#accordion-content-6')).toBeVisible();
        await activePill(page, 'select-rds-permanent-cross', 'false').click();
        await expect(activePill(page, 'select-rds-permanent-cross', 'false')).toHaveClass(/active/);
        await activePill(page, 'select-rds-dynamic', 'false').click();
        await expect(activePill(page, 'select-rds-dynamic', 'false')).toHaveClass(/active/);

        // The floating speed is only reachable while floating is on, and it has
        // to survive the reload next to the flag that un-dims it.
        await activePill(page, 'select-rds-floating', 'true').click();
        await expect(activePill(page, 'select-rds-floating', 'true')).toHaveClass(/active/);
        await activePill(page, 'select-rds-float-speed', 'fast').click();
        await expect(activePill(page, 'select-rds-float-speed', 'fast')).toHaveClass(/active/);

        await page.click('#btn-close-settings');
        await page.reload();
        await openSheet(page);
        await page.click('#settings-tab-rds');

        await expect(activePill(page, 'select-rds-start-disparity', '2')).toHaveClass(/active/);
        await expect(activePill(page, 'select-rds-dot-size', '6')).toHaveClass(/active/);
        await expect(activePill(page, 'select-rds-density', '0.65')).toHaveClass(/active/);
        await expect(activePill(page, 'select-rds-autonext', 'false')).toHaveClass(/active/);

        await page.click('#accordion-header-6');
        await expect(activePill(page, 'select-rds-permanent-cross', 'false')).toHaveClass(/active/);
        await expect(activePill(page, 'select-rds-dynamic', 'false')).toHaveClass(/active/);
        await expect(activePill(page, 'select-rds-floating', 'true')).toHaveClass(/active/);
        await expect(activePill(page, 'select-rds-float-speed', 'fast')).toHaveClass(/active/);
    });

    test('dims and disables the floating-speed row until floating is on', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#settings-tab-rds');
        await page.click('#accordion-header-6');

        const row = page.locator('#row-rds-floating-speed');
        const group = page.locator('#select-rds-float-speed');
        const slow = page.locator('#select-rds-float-speed .pill-btn[data-value="slow"]');
        const floatingOn = activePill(page, 'select-rds-floating', 'true');
        const floatingOff = activePill(page, 'select-rds-floating', 'false');

        // `main:src/controller/settings.ts:354 → disableRow`: dimmed and inert, not
        // removed, exactly like the crowding rows of Task 4.
        await expect(row).toBeVisible();
        await expect(row).toHaveCSS('opacity', '0.5');
        await expect(group).toHaveCSS('pointer-events', 'none');
        await expect(slow).toBeDisabled();

        await floatingOn.click();
        await expect(floatingOn).toHaveClass(/active/);
        await expect(row).toHaveCSS('opacity', '1');
        await expect(group).toHaveCSS('pointer-events', 'auto');
        await expect(slow).toBeEnabled();

        await slow.click();
        await expect(slow).toHaveClass(/active/);

        await floatingOff.click();
        await expect(floatingOff).toHaveClass(/active/);
        await expect(row).toHaveCSS('opacity', '0.5');
        await expect(group).toHaveCSS('pointer-events', 'none');
        await expect(slow).toBeDisabled();
        // The chosen speed survives the dimming, it is only unreachable.
        await expect(slow).toHaveClass(/active/);
    });

    test('keeps RDS vertical randomization and floating mutually exclusive', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);
        await page.click('#settings-tab-rds');
        await page.click('#accordion-header-6');

        const randomizeOn = activePill(page, 'select-rds-randomize-vertical', 'true');
        const randomizeOff = activePill(page, 'select-rds-randomize-vertical', 'false');
        const floatingOn = activePill(page, 'select-rds-floating', 'true');
        const floatingOff = activePill(page, 'select-rds-floating', 'false');
        const row = page.locator('#row-rds-floating-speed');

        await randomizeOn.click();
        await expect(randomizeOn).toHaveClass(/active/);
        await expect(floatingOff).toHaveClass(/active/);
        await expect(row).toHaveCSS('opacity', '0.5');

        await floatingOn.click();
        await expect(floatingOn).toHaveClass(/active/);
        await expect(randomizeOff).toHaveClass(/active/);
        await expect(randomizeOn).not.toHaveClass(/active/);
        await expect(row).toHaveCSS('opacity', '1');

        await randomizeOn.click();
        await expect(randomizeOn).toHaveClass(/active/);
        await expect(floatingOff).toHaveClass(/active/);
        await expect(row).toHaveCSS('opacity', '0.5');
    });

    test('keeps the container attributes across a switch to the synoptophore', async ({ page }) => {
        // A level that is not the default proves the attribute carries the live
        // Gabor level instead of a constant.
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({ version: 2, gabor: { startLevel: 3 } }));
        });
        await page.goto('/');

        await expect(page.locator('#container')).toHaveAttribute('data-level', '3');
        await expect(page.locator('#score-text')).toHaveAttribute('data-warning-active', 'false');

        await openSheet(page);
        await page.click('#settings-tab-synop');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'synoptophore');

        // `main:src/ui/view-controller.ts:161` writes the RDS level in RDS and the
        // Gabor level everywhere else, so the synoptophore keeps the Gabor value...
        await expect(page.locator('#container')).toHaveAttribute('data-level', '3');
        // ...and its scoreboard never touches the warning attribute, so the "false"
        // written by the Gabor board survives the switch.
        await expect(page.locator('#score-text')).toHaveAttribute('data-warning-active', 'false');
    });

    test('switches the modality from the tabs and keeps it after reload', async ({ page }) => {
        await page.goto('/');
        await openSheet(page);

        await expect(page.locator('#settings-tab-gabor')).toHaveClass(/active/);

        await page.click('#settings-tab-rds');
        await expect(page.locator('#settings-tab-rds')).toHaveClass(/active/);
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'rds');
        await expect(page.locator('#select-rds-session-limit')).toBeVisible();
        await expect(page.locator('#select-session-limit')).toBeHidden();

        await page.click('#settings-tab-synop');
        await expect(page.locator('#settings-tab-synop')).toHaveClass(/active/);
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'synoptophore');
        await expect(page.locator('#select-rds-session-limit')).toBeHidden();

        await page.click('#settings-tab-gabor');
        await expect(page.locator('#select-session-limit')).toBeVisible();

        await page.click('#btn-close-settings');
        await expect(page.locator('#btn-start')).toHaveText(/Start Flash/);

        await page.click('#btn-settings');
        await page.click('#settings-tab-rds');
        await page.click('#btn-close-settings');
        await page.reload();
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'rds');
        await expect(page.locator('#btn-start')).toHaveText(/Start Stereogram/);
    });
});
