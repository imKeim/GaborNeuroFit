import { test, expect, type Browser, type Page } from '@playwright/test';

/**
 * Everyday-logic walkthrough of the settings sheet.
 *
 * The table-driven cases visit every settings group in its own mode, prove that
 * an enabled alternative pill becomes the single active value and survives a
 * reload, and the special cases walk the language, presets, accordions, sliders,
 * nudges, timer and calibration button. The audit cases at the bottom pin the
 * everyday-logic behaviour fixed by the 19.12.2026 audit wave: boiling noise
 * switch, red-filter routing in stereograms and the L/R card, the 3D accordion,
 * custom-view 3D preservation, help wording and the clean protocol block.
 */

type Mode = 'gabor' | 'synoptophore' | 'rds';
type Setup = 'crowding' | 'static' | 'floating' | '3d';

interface ControlCase {
    id: string;
    mode: Mode;
    accordion?: number;
    setup?: Setup;
}

const CONTROL_CASES: readonly ControlCase[] = [
    // Global group
    { id: 'select-session-limit', mode: 'gabor' },
    { id: 'select-timer-limit', mode: 'gabor' },
    { id: 'select-mono-audio', mode: 'gabor' },

    // Gabor base protocol
    { id: 'select-start-level', mode: 'gabor' },
    { id: 'select-autonext', mode: 'gabor' },

    // Gabor & speed
    { id: 'select-flash-duration', mode: 'gabor', accordion: 2 },
    { id: 'select-stage-advance', mode: 'gabor', accordion: 2 },
    { id: 'select-static', mode: 'gabor', accordion: 2 },
    { id: 'select-flicker', mode: 'gabor', accordion: 2, setup: 'static' },

    // Gabor & complexity
    { id: 'select-permanent-cross', mode: 'gabor', accordion: 3 },
    { id: 'select-low-contrast', mode: 'gabor', accordion: 3 },
    { id: 'select-dynamic-level-drift', mode: 'gabor', accordion: 3 },
    { id: 'select-density-variance', mode: 'gabor', accordion: 3 },
    { id: 'select-shape-variance', mode: 'gabor', accordion: 3 },
    { id: 'select-peripheral', mode: 'gabor', accordion: 3 },
    { id: 'select-crowding', mode: 'gabor', accordion: 3 },
    { id: 'select-crowding-mode', mode: 'gabor', accordion: 3, setup: 'crowding' },
    { id: 'select-flanker-distance', mode: 'gabor', accordion: 3, setup: 'crowding' },
    { id: 'select-orthogonal-flankers', mode: 'gabor', accordion: 3, setup: 'crowding' },
    { id: 'select-dynamic-flankers', mode: 'gabor', accordion: 3, setup: 'crowding' },

    // Binocular 3D setup (needs a 3D preset so the accordion opens)
    { id: 'select-anaglyph', mode: 'gabor', accordion: 4, setup: '3d' },
    { id: 'select-red-side', mode: 'gabor', accordion: 4, setup: '3d' },
    { id: 'select-lazy-side', mode: 'gabor', accordion: 4, setup: '3d' },
    { id: 'select-fusion-lock', mode: 'gabor', accordion: 4, setup: '3d' },

    // Synoptophore core + support
    { id: 'select-pull-speed', mode: 'synoptophore' },
    { id: 'select-target-type', mode: 'synoptophore' },
    { id: 'select-target-size', mode: 'synoptophore' },
    { id: 'select-synop-lazy-grid', mode: 'synoptophore', accordion: 5 },
    { id: 'select-synop-strong-grid', mode: 'synoptophore', accordion: 5 },
    { id: 'select-synop-flicker', mode: 'synoptophore', accordion: 5 },
    { id: 'select-synop-lock-y', mode: 'synoptophore', accordion: 5 },
    { id: 'select-synop-lock-x', mode: 'synoptophore', accordion: 5 },

    // Stereogram core + dynamics
    { id: 'select-rds-session-limit', mode: 'rds' },
    { id: 'select-rds-start-disparity', mode: 'rds' },
    { id: 'select-rds-dot-size', mode: 'rds' },
    { id: 'select-rds-density', mode: 'rds' },
    { id: 'select-rds-autonext', mode: 'rds' },
    { id: 'select-rds-permanent-cross', mode: 'rds', accordion: 6 },
    { id: 'select-rds-dynamic', mode: 'rds', accordion: 6 },
    { id: 'select-rds-randomize-vertical', mode: 'rds', accordion: 6 },
    { id: 'select-rds-floating', mode: 'rds', accordion: 6 },
    { id: 'select-rds-float-speed', mode: 'rds', accordion: 6, setup: 'floating' },
];

const modeTab = (mode: Mode): string => (mode === 'synoptophore' ? '#settings-tab-synop' : `#settings-tab-${mode}`);

const stored = (page: Page) =>
    page.evaluate(() => JSON.parse(localStorage.getItem('gnf.settings.v2') ?? '{}') as Record<string, unknown>);

/** Boot with a deterministic language/mode and a clean saved tree. */
async function boot(page: Page, mode: Mode = 'gabor'): Promise<void> {
    await page.goto('/');
    await page.evaluate(
        (seedMode) =>
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({ version: 2, system: { lang: 'en', mode: seedMode } })
            ),
        mode
    );
    await page.goto(`/?mode=${mode}`);
    await expect(page.locator('#container')).toHaveAttribute('data-app-mode', mode);
}

async function openSheet(page: Page): Promise<void> {
    await page.click('#btn-settings');
    await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);
}

async function openAccordion(page: Page, id: number): Promise<void> {
    const header = page.locator(`#accordion-header-${id}`);
    await expect(header).toBeVisible();
    if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
    await expect(header).toHaveAttribute('aria-expanded', 'true');
}

async function applySetup(page: Page, setup: Setup | undefined): Promise<void> {
    if (setup === '3d') {
        await page.click('#select-preset-mode .preset-card[data-value="binocular"]');
        return;
    }
    if (setup === 'crowding') {
        await openAccordion(page, 3);
        await page.click('#select-crowding .pill-btn[data-value="true"]');
        return;
    }
    if (setup === 'static') {
        await openAccordion(page, 2);
        await page.click('#select-static .pill-btn[data-value="true"]');
        return;
    }
    if (setup === 'floating') {
        await openAccordion(page, 6);
        await page.click('#select-rds-floating .pill-btn[data-value="true"]');
    }
}

async function overlayHash(page: Page): Promise<number> {
    return page.evaluate(() => {
        const canvas = document.getElementById('overlayCanvas') as HTMLCanvasElement;
        const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
        let hash = 2166136261;
        for (let index = 0; index < data.length; index += 4) {
            hash ^= data[index];
            hash = Math.imul(hash, 16777619);
            hash ^= data[index + 1];
            hash = Math.imul(hash, 16777619);
            hash ^= data[index + 2];
            hash = Math.imul(hash, 16777619);
            hash ^= data[index + 3];
            hash = Math.imul(hash, 16777619);
        }
        return hash >>> 0;
    });
}

/** One frozen active RDS frame; deterministic seed and fake clock keep it repeatable. */
async function captureRdsFrame(browser: Browser, hardware: Record<string, unknown>): Promise<number> {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.addInitScript(
        ({ hardware: hw, seed }) => {
            let state = seed;
            Math.random = () => {
                state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
                return state / 4294967296;
            };
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { lang: 'en', mode: 'rds' },
                    hardware: { redEyeSide: 'left', lazyEyeSide: 'left', calibrators: { r: 255, g: 255, b: 255 }, ...hw },
                    rds: { autoAdvance: false },
                })
            );
        },
        { hardware, seed: 424242 }
    );
    await page.clock.install();
    await page.goto('/?mode=rds');
    await page.clock.runFor(600);
    await page.locator('#btn-start').click({ force: true });
    await page.clock.runFor(220);
    await expect(page.locator('#container')).toHaveAttribute('data-cross-state', 'white-halo');
    const hash = await overlayHash(page);
    await context.close();
    return hash;
}

/** Three deterministic active RDS frames 70 ms apart. */
async function captureRdsNoiseFrames(browser: Browser, dynamic: boolean): Promise<number[]> {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.addInitScript(
        ({ dynamic: boiling, seed }) => {
            let state = seed;
            Math.random = () => {
                state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
                return state / 4294967296;
            };
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { lang: 'en', mode: 'rds' },
                    rds: { autoAdvance: false, dynamic: boiling },
                })
            );
        },
        { dynamic, seed: 12345 }
    );
    await page.clock.install();
    await page.goto('/?mode=rds');
    await page.clock.runFor(600);
    await page.locator('#btn-start').click({ force: true });
    await page.clock.runFor(220);
    await expect(page.locator('#container')).toHaveAttribute('data-cross-state', 'white-halo');
    const hashes = [await overlayHash(page)];
    for (let step = 0; step < 2; step += 1) {
        await page.clock.runFor(70);
        hashes.push(await overlayHash(page));
    }
    await context.close();
    return hashes;
}

/** Frozen L/R calibration card with deterministic hardware settings. */
async function captureFusionCard(
    browser: Browser,
    hardware: Record<string, unknown>,
    mode: 'gabor' | 'rds' = 'gabor'
): Promise<number> {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.addInitScript(
        ({ hw, mode: seededMode }) => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { lang: 'en', mode: seededMode },
                    hardware: { anaglyph: true, redEyeSide: 'left', lazyEyeSide: 'left', ...hw },
                    gabor: { preset: 'custom' },
                })
            );
        },
        { hw: hardware, mode }
    );
    await page.goto(mode === 'rds' ? '/?mode=rds' : '/');
    await openSheet(page);
    await openAccordion(page, 4);
    await page.click('#btn-fusion-test');
    await expect(page.locator('#btn-fusion-test')).toHaveClass(/active/);
    const hash = await overlayHash(page);
    await context.close();
    return hash;
}

test.describe('settings sheet: everyday-logic walkthrough', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'settings logic walkthrough runs on Chromium');

    // ================= Table-driven pill coverage =================

    test('walks every pill group (43 groups in the sheet) without gaps', async ({ page }) => {
        // Guard against a new control silently escaping the table: the sheet's DOM
        // must contain exactly the groups/cards/sliders/accordions listed here.
        await boot(page, 'gabor');
        await openSheet(page);
        const inventory = await page.evaluate(() => {
            const sheet = document.getElementById('settings-modal')!;
            const ids = (selector: string) =>
                [...sheet.querySelectorAll(selector)].map((element) => ({ id: element.id, value: element.getAttribute('data-value') }));
            return {
                groups: [...sheet.querySelectorAll('.pill-group')].map((element) => element.id).sort(),
                sliders: [...sheet.querySelectorAll('input[type="range"]')].map((element) => element.id).sort(),
                nudges: [...sheet.querySelectorAll('.nudge-btn')].map(
                    (element) => `${element.getAttribute('data-nudge-target')}:${element.getAttribute('data-nudge-dir')}`
                ).sort(),
                cards: ids('.preset-card').map((entry) => entry.value).sort(),
                headers: ids('.accordion-header').map((entry) => entry.id).sort(),
                tabs: ids('.modal-tab-bar .tab-btn').map((entry) => entry.id),
            };
        });
        expect(inventory.groups).toEqual([...CONTROL_CASES.map((entry) => entry.id), 'select-lang'].sort());
        expect(new Set(inventory.groups).size).toBe(43);
        expect(inventory.sliders).toEqual([
            'range-strong-attenuation',
            'slider-left-r',
            'slider-right-b',
            'slider-right-g',
        ]);
        expect(inventory.nudges).toEqual(
            [
                'range-strong-attenuation:-1',
                'range-strong-attenuation:1',
                'slider-left-r:-1',
                'slider-left-r:1',
                'slider-right-b:-1',
                'slider-right-b:1',
                'slider-right-g:-1',
                'slider-right-g:1',
            ].sort()
        );
        expect(inventory.cards).toEqual(['binocular', 'blitz', 'custom', 'flicker', 'occlusion', 'peripheral']);
        expect(inventory.headers).toEqual([
            'accordion-header-2',
            'accordion-header-3',
            'accordion-header-4',
            'accordion-header-5',
            'accordion-header-6',
        ]);
        expect(inventory.tabs).toEqual(['settings-tab-gabor', 'settings-tab-synop', 'settings-tab-rds']);
    });

    for (const entry of CONTROL_CASES) {
        test(`pill #${entry.id} becomes the single active value and survives reload`, async ({ page }) => {
            await boot(page, entry.mode);
            await openSheet(page);
            if (entry.mode !== 'gabor') await page.click(modeTab(entry.mode));
            await applySetup(page, entry.setup);
            if (entry.accordion !== undefined) await openAccordion(page, entry.accordion);

            const group = page.locator(`#${entry.id}`);
            await expect(group).toBeVisible();
            const alternative = group.locator('.pill-btn:not(.active):not([disabled])').first();
            await expect(alternative).toHaveCount(1);
            const value = await alternative.getAttribute('data-value');
            expect(value).not.toBeNull();

            const before = await stored(page);
            await alternative.click();
            await expect(group.locator('.pill-btn.active')).toHaveCount(1);
            await expect(group.locator('.pill-btn.active')).toHaveAttribute('data-value', value!);
            await expect(group.locator(`.pill-btn[data-value="${value}"]`)).toHaveAttribute('aria-pressed', 'true');
            expect(await stored(page)).not.toEqual(before);

            await page.reload();
            await expect(page.locator('#container')).toHaveAttribute('data-app-mode', entry.mode);
            await openSheet(page);
            const activeAfterReload = page.locator(`#${entry.id} .pill-btn.active`);
            await expect(activeAfterReload).toHaveCount(1);
            await expect(activeAfterReload).toHaveAttribute('data-value', value!);
        });
    }

    // ================= Language =================

    test('language switches every sheet label live and persists across reload', async ({ page }) => {
        await boot(page, 'gabor');
        await openSheet(page);
        await expect(page.locator('#settingsTitle')).toHaveText('Configuration Panel');

        await page.click('#select-lang .pill-btn[data-value="ru"]');
        await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
        await expect(page.locator('#settingsTitle')).toHaveText('Панель настроек');
        await expect(page.locator('#select-lang .pill-btn.active')).toHaveAttribute('data-value', 'ru');
        await expect(page.locator('[data-i18n-html="helpSessionLimit"]').first()).toContainText('Назначение');
        expect(((await stored(page)) as { system: { lang: string } }).system.lang).toBe('ru');

        await page.reload();
        await openSheet(page);
        await expect(page.locator('#settingsTitle')).toHaveText('Панель настроек');
        await expect(page.locator('#select-lang .pill-btn.active')).toHaveAttribute('data-value', 'ru');
    });

    // ================= Preset cards =================

    test('all six protocol cards apply their template and move the highlight', async ({ page }) => {
        await boot(page, 'gabor');
        await openSheet(page);

        const cards = page.locator('#select-preset-mode .preset-card');
        const values = await cards.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-value')));
        expect(values).toEqual(['occlusion', 'blitz', 'binocular', 'flicker', 'peripheral', 'custom']);

        for (const [preset, probe] of [
            ['blitz', (s: Record<string, any>) => s.gabor.flashDuration === '100' && s.gabor.dynamicLevelDrift === true],
            ['occlusion', (s: Record<string, any>) => s.hardware.anaglyph === false && s.gabor.crowding.enabled === false],
            ['binocular', (s: Record<string, any>) => s.hardware.anaglyph === true && s.gabor.crowding.enabled === true],
            ['flicker', (s: Record<string, any>) => s.gabor.static === true && s.gabor.flicker === true],
            ['peripheral', (s: Record<string, any>) => s.gabor.peripheral === true && s.gabor.flashDuration === '200'],
            ['custom', (s: Record<string, any>) => s.gabor.preset === 'custom'],
        ] as const) {
            const card = page.locator(`#select-preset-mode .preset-card[data-value="${preset}"]`);
            await card.click();
            await expect(card).toHaveClass(/active/);
            await expect(card).toHaveAttribute('aria-pressed', 'true');
            await expect(page.locator('#select-preset-mode .preset-card.active')).toHaveCount(1);
            expect(probe((await stored(page)) as Record<string, any>)).toBe(true);
            // Clicking the active card is inert.
            const before = await stored(page);
            await card.click();
            expect(await stored(page)).toEqual(before);
        }

        // Keyboard activation uses the same path.
        const binocular = page.locator('#select-preset-mode .preset-card[data-value="binocular"]');
        await binocular.focus();
        await page.keyboard.press('Enter');
        await expect(binocular).toHaveClass(/active/);
        const blitz = page.locator('#select-preset-mode .preset-card[data-value="blitz"]');
        await blitz.focus();
        await page.keyboard.press(' ');
        await expect(blitz).toHaveClass(/active/);

        await page.reload();
        await openSheet(page);
        await expect(page.locator('#select-preset-mode .preset-card.active')).toHaveAttribute('data-value', 'blitz');
    });

    // ================= Mode tabs, visibility and accordions =================

    test('mode tabs swap only their own sections and accordions open one at a time', async ({ page }) => {
        await boot(page, 'gabor');
        await openSheet(page);

        const isVisible = (selector: string) =>
            page.locator(selector).evaluate((element) => {
                const style = getComputedStyle(element);
                return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0;
            });

        // Default Gabor + occlusion: the 3D header stays reachable while the
        // calibration panel inside is inert and the master 3D switch is live.
        await expect(page.locator('#settings-tab-gabor')).toHaveClass(/active/);
        const hardwareHeader = page.locator('#accordion-header-4');
        await expect(hardwareHeader).toHaveCSS('opacity', '1');
        await expect(hardwareHeader).toHaveCSS('pointer-events', 'auto');
        await expect(hardwareHeader).toHaveAttribute('tabindex', '0');
        await hardwareHeader.click();
        await expect(hardwareHeader).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('#anaglyph-settings-panel')).toHaveCSS('opacity', '0.4');
        await expect(page.locator('#select-anaglyph .pill-btn[data-value="false"]')).toHaveClass(/active/);
        await expect(page.locator('#select-anaglyph .pill-btn[data-value="true"]')).toBeEnabled();

        expect(await isVisible('#select-session-limit')).toBe(true);
        expect(await isVisible('#select-rds-session-limit')).toBe(false);
        expect(await isVisible('#select-start-level')).toBe(true);
        expect(await isVisible('#select-pull-speed')).toBe(false);

        // One accordion open at a time, keyed by its header.
        await openAccordion(page, 2);
        expect(await isVisible('#accordion-content-2')).toBe(true);
        await openAccordion(page, 3);
        expect(await isVisible('#accordion-content-2')).toBe(false);
        expect(await isVisible('#accordion-content-3')).toBe(true);

        // Synoptophore: its own rows appear, Gabor rows disappear.
        await page.click('#settings-tab-synop');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'synoptophore');
        expect(await isVisible('#select-pull-speed')).toBe(true);
        expect(await isVisible('#select-start-level')).toBe(false);
        expect(await isVisible('#select-rds-session-limit')).toBe(false);
        await expect(page.locator('#accordion-header-4')).toHaveCSS('opacity', '1');
        await openAccordion(page, 5);
        expect(await isVisible('#accordion-content-5')).toBe(true);

        // Stereogram: its own rows appear, Synoptophore and Gabor rows hide.
        await page.click('#settings-tab-rds');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'rds');
        expect(await isVisible('#select-rds-session-limit')).toBe(true);
        expect(await isVisible('#select-rds-start-disparity')).toBe(true);
        expect(await isVisible('#select-pull-speed')).toBe(false);
        expect(await isVisible('#select-start-level')).toBe(false);
        await openAccordion(page, 6);
        expect(await isVisible('#accordion-content-6')).toBe(true);
        await openAccordion(page, 4);
        expect(await isVisible('#select-red-side')).toBe(true);
        // RDS is binocularly symmetric: the lazy-eye pill is not applicable to
        // the stereogram and stays hidden in the normal sheet.
        expect(await isVisible('#select-lazy-side')).toBe(false);

        await page.click('#btn-close-settings');
        // Drop the URL override and prove the chosen mode is in the saved tree.
        await page.goto('/');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'rds');
        await openSheet(page);
        await expect(page.locator('#settings-tab-rds')).toHaveClass(/active/);
    });

    // ================= Sliders, nudges, calibration and fusion test =================

    test('hardware sliders, nudges and the fusion test respond, clamp and persist', async ({ page }) => {
        await boot(page, 'gabor');
        await openSheet(page);
        await page.click('#select-preset-mode .preset-card[data-value="binocular"]');
        await openAccordion(page, 4);

        const setRange = (selector: string, value: number) =>
            page.locator(selector).evaluate((element, next) => {
                const input = element as HTMLInputElement;
                input.value = String(next);
                input.dispatchEvent(new Event('input', { bubbles: true }));
            }, value);

        await expect(page.locator('#row-strong-attenuation')).toBeVisible();
        await expect(page.locator('#val-strong-attenuation')).toHaveText('30%');
        await page.locator('.nudge-btn[data-nudge-target="range-strong-attenuation"][data-nudge-dir="1"]').click();
        await expect(page.locator('#val-strong-attenuation')).toHaveText('35%');
        await page.locator('.nudge-btn[data-nudge-target="range-strong-attenuation"][data-nudge-dir="-1"]').click();
        await expect(page.locator('#val-strong-attenuation')).toHaveText('30%');
        await setRange('#range-strong-attenuation', 50);
        await expect(page.locator('#val-strong-attenuation')).toHaveText('50%');
        expect(((await stored(page)) as Record<string, any>).hardware.strongEyeContrastFactor).toBeCloseTo(0.5);

        // Calibrators: R/G/B are 255 (+128) and every nudge moves by one.
        await expect(page.locator('#val-calib-r')).toHaveText('+128');
        await page.locator('.nudge-btn[data-nudge-target="slider-left-r"][data-nudge-dir="-1"]').click();
        await expect(page.locator('#val-calib-r')).toHaveText('+127');
        await expect(page.locator('#slider-left-r')).toHaveValue('254');
        await page.locator('.nudge-btn[data-nudge-target="slider-left-r"][data-nudge-dir="1"]').click();
        await expect(page.locator('#val-calib-r')).toHaveText('+128');

        // Clamp at the Gabor floor (127): the minus nudge does nothing at the bound.
        await setRange('#slider-left-r', 127);
        await expect(page.locator('#val-calib-r')).toHaveText('0');
        await page.locator('.nudge-btn[data-nudge-target="slider-left-r"][data-nudge-dir="-1"]').click();
        await expect(page.locator('#slider-left-r')).toHaveValue('127');

        await setRange('#slider-right-g', 127);
        await expect(page.locator('#val-calib-g')).toHaveText('0');
        await page.locator('.nudge-btn[data-nudge-target="slider-right-g"][data-nudge-dir="-1"]').click();
        await expect(page.locator('#slider-right-g')).toHaveValue('127');
        await page.locator('.nudge-btn[data-nudge-target="slider-right-g"][data-nudge-dir="1"]').click();
        await expect(page.locator('#slider-right-g')).toHaveValue('128');
        await expect(page.locator('#val-calib-g')).toHaveText('+1');

        await page.locator('.nudge-btn[data-nudge-target="slider-right-b"][data-nudge-dir="-1"]').click();
        await expect(page.locator('#val-calib-b')).toHaveText('+127');
        await page.locator('.nudge-btn[data-nudge-target="slider-right-b"][data-nudge-dir="1"]').click();
        await expect(page.locator('#val-calib-b')).toHaveText('+128');

        await page.reload();
        await openSheet(page);
        await openAccordion(page, 4);
        await expect(page.locator('#val-strong-attenuation')).toHaveText('50%');
        await expect(page.locator('#val-calib-r')).toHaveText('0');
        await expect(page.locator('#val-calib-g')).toHaveText('+1');
        await expect(page.locator('#val-calib-b')).toHaveText('+128');

        // Synoptophore has independent calibrators with the full 0..255 range.
        await page.click('#settings-tab-synop');
        await openAccordion(page, 4);
        await expect(page.locator('#slider-left-r')).toHaveAttribute('min', '0');
        await setRange('#slider-left-r', 50);
        await expect(page.locator('#val-calib-r')).toHaveText('-77');

        await page.click('#settings-tab-gabor');
        await openAccordion(page, 4);
        await expect(page.locator('#val-calib-r')).toHaveText('0');
        await page.click('#settings-tab-synop');
        await openAccordion(page, 4);
        await expect(page.locator('#val-calib-r')).toHaveText('-77');

        // The L/R fusion test takes over the sheet and the arena, then gives back.
        await page.click('#btn-fusion-test');
        await expect(page.locator('#btn-fusion-test')).toHaveClass(/active/);
        await expect(page.locator('#settings-modal')).toHaveClass(/calibration-mode/);
        await page.click('#btn-fusion-test');
        await expect(page.locator('#btn-fusion-test')).not.toHaveClass(/active/);
        await expect(page.locator('#settings-modal')).not.toHaveClass(/calibration-mode/);
    });

    // ================= Timer =================

    test('timer duration resets the remaining time and pauses, as the help says', async ({ page }) => {
        await page.clock.install();
        await boot(page, 'gabor');
        await page.clock.runFor(300);
        await openSheet(page);

        const readout = page.locator('.timer-capsule__readout');
        const toggle = page.locator('#btn-timer-toggle');
        await expect(readout).toHaveAttribute('aria-label', /10:00/);

        await page.click('#select-timer-limit .pill-btn[data-value="5"]');
        await expect(readout).toHaveAttribute('aria-label', /05:00/);

        await page.click('#btn-close-settings');
        await toggle.click();
        await page.clock.runFor(2000);
        await expect(toggle).toHaveAttribute('aria-pressed', 'true');
        await expect(readout).toHaveAttribute('aria-label', /04:5[78]/);

        await openSheet(page);
        await page.click('#select-timer-limit .pill-btn[data-value="15"]');
        await expect(readout).toHaveAttribute('aria-label', /15:00/);
        await page.click('#btn-close-settings');
        await expect(toggle).toHaveAttribute('aria-pressed', 'false');
        await expect(toggle).toHaveAttribute('aria-label', 'Start timer');
        await expect(readout).toHaveAttribute('aria-label', /15:00/);
    });

    // ================= Everyday-logic audit regressions =================

    test('RDS "Dynamic Stereogram (Boiling Noise)" switch controls the boiling', async ({ browser }) => {
        const still = await captureRdsNoiseFrames(browser, false);
        expect(still[1], 'a resting stereogram with boiling noise off must keep its dots').toBe(still[0]);
        expect(still[2]).toBe(still[0]);

        const boiling = await captureRdsNoiseFrames(browser, true);
        expect(boiling[1], 'with boiling noise on the dots must keep changing').not.toBe(boiling[0]);
        expect(boiling[2]).not.toBe(boiling[1]);
    });

    test('RDS red-filter side changes the stereogram', async ({ browser }) => {
        const redLeft = await captureRdsFrame(browser, { redEyeSide: 'left' });
        const redRight = await captureRdsFrame(browser, { redEyeSide: 'right' });
        const calibrated = await captureRdsFrame(browser, {
            calibrators: { r: 255, g: 200, b: 255 },
        });

        // Positive control: a setting the RDS engine really reads does change the frame.
        expect(calibrated).not.toBe(redLeft);
        expect(redRight, 'flipping the red filter must swap which eye gets which channel').not.toBe(redLeft);
    });

    test('RDS hides the lazy-eye control in the normal sheet and shows it for the L/R test', async ({ page }) => {
        await boot(page, 'rds');
        await openSheet(page);
        await openAccordion(page, 4);

        const lazy = page.locator('#select-lazy-side');
        await expect(lazy).toBeHidden();
        await expect(page.locator('#select-red-side')).toBeVisible();

        await page.click('#btn-fusion-test');
        await expect(page.locator('#settings-modal')).toHaveClass(/calibration-mode/);
        await expect(lazy).toBeVisible();
        const right = lazy.locator('.pill-btn[data-value="right"]');
        await expect(right).toBeEnabled();
        await right.click();
        await expect(right).toHaveClass(/active/);
        await expect(right).toHaveAttribute('aria-pressed', 'true');
        expect(((await stored(page)) as Record<string, any>).hardware.lazyEyeSide).toBe('right');

        await page.click('#btn-fusion-test');
        await expect(page.locator('#settings-modal')).not.toHaveClass(/calibration-mode/);
        await expect(lazy).toBeHidden();
    });

    test('L/R calibration card follows both eye sides, including from Stereogram settings', async ({ browser }) => {
        const redLeft = await captureFusionCard(browser, { redEyeSide: 'left' });
        const redRight = await captureFusionCard(browser, { redEyeSide: 'right' });
        const lazyLeft = await captureFusionCard(browser, { lazyEyeSide: 'left' });
        const lazyRight = await captureFusionCard(browser, { lazyEyeSide: 'right' });

        expect(lazyRight, 'marking the other lazy eye must change the attenuated channel').not.toBe(lazyLeft);
        expect(redRight, 'flipping the red filter must change the calibration card').not.toBe(redLeft);

        const rdsLazyLeft = await captureFusionCard(browser, { lazyEyeSide: 'left' }, 'rds');
        const rdsLazyRight = await captureFusionCard(browser, { lazyEyeSide: 'right' }, 'rds');
        expect(rdsLazyRight, 'lazy-eye side is live in RDS through the calibration card').not.toBe(rdsLazyLeft);
    });

    test('3D stays selectable in the manual Gabor preset even when it was off', async ({ page }) => {
        await boot(page, 'gabor');
        await openSheet(page);
        await openAccordion(page, 2);
        await page.click('#select-flash-duration .pill-btn[data-value="350"]');
        await expect(page.locator('#select-preset-mode .preset-card.active')).toHaveAttribute('data-value', 'custom');

        const header = page.locator('#accordion-header-4');
        await expect(header).toHaveCSS('opacity', '1');
        await expect(header).toHaveCSS('pointer-events', 'auto');
        await expect(header).toHaveAttribute('tabindex', '0');

        await header.click();
        await expect(page.locator('#accordion-content-4')).toBeVisible();
        await page.click('#select-anaglyph .pill-btn[data-value="true"]');

        expect(((await stored(page)) as Record<string, any>).hardware.anaglyph).toBe(true);
        await expect(page.locator('#select-anaglyph .pill-btn[data-value="true"]')).toHaveClass(/active/);
        await expect(page.locator('#select-preset-mode .preset-card.active')).toHaveAttribute('data-value', 'custom');

        // Turning 3D off again keeps the group open so it can be turned back on.
        await page.click('#select-anaglyph .pill-btn[data-value="false"]');
        expect(((await stored(page)) as Record<string, any>).hardware.anaglyph).toBe(false);
        await expect(page.locator('#accordion-content-4')).toBeVisible();
        await expect(page.locator('#select-anaglyph .pill-btn[data-value="true"]')).toBeEnabled();
    });

    test('visiting the Stereogram tab does not silently enable 3D in the Custom Gabor preset', async ({ page }) => {
        await boot(page, 'gabor');
        await openSheet(page);
        await openAccordion(page, 2);
        await page.click('#select-flash-duration .pill-btn[data-value="350"]');
        expect(((await stored(page)) as Record<string, any>).hardware.anaglyph).toBe(false);

        await page.click('#settings-tab-rds');
        expect(((await stored(page)) as Record<string, any>).hardware.anaglyph).toBe(true);
        await page.click('#settings-tab-gabor');

        expect(((await stored(page)) as Record<string, any>).hardware.anaglyph).toBe(false);
        await expect(page.locator('#select-anaglyph .pill-btn.active')).toHaveAttribute('data-value', 'false');
    });

    test('help promises match the offered values and auto-next wording in both locales', async ({ page }) => {
        await boot(page, 'gabor');
        await openSheet(page);

        const readHelp = async (lang: 'en' | 'ru', key: string) => {
            await page.click(`#select-lang .pill-btn[data-value="${lang}"]`);
            return (await page.locator(`#settings-modal [data-i18n-html="${key}"]`).first().textContent()) ?? '';
        };
        const rdsOffered = await page
            .locator('#select-rds-session-limit .pill-btn')
            .evaluateAll((nodes) => nodes.map((node) => Number(node.getAttribute('data-value'))));

        const ruLimit = await readHelp('ru', 'helpSessionLimit');
        const enLimit = await readHelp('en', 'helpSessionLimit');
        expect(ruLimit).toContain('30');
        expect(ruLimit).not.toContain('25');
        expect(enLimit).toContain('30');
        expect(rdsOffered).toContain(30);

        const ruAuto = await readHelp('ru', 'helpAutonext');
        expect(ruAuto).not.toContain('после верного ответа');
        expect(ruAuto).toContain('после ответа');
        const ruRdsAuto = await readHelp('ru', 'helpRdsAutonext');
        expect(ruRdsAuto).not.toContain('после верного ответа');
        expect(ruRdsAuto).toContain('после ответа');
    });

    test('switching the Gabor therapy protocol starts a clean block', async ({ page }) => {
        await boot(page, 'gabor');
        await page.evaluate(() => {
            const settings = JSON.parse(localStorage.getItem('gnf.settings.v2') ?? '{}');
            settings.gabor = { ...settings.gabor, autoAdvance: false };
            localStorage.setItem('gnf.settings.v2', JSON.stringify(settings));
        });
        await page.reload();
        await page.locator('#btn-start').click({ force: true });
        // Let the cue and the level-1 adaptive exposure finish, then answer.
        await page.waitForTimeout(700);
        await page.click('#btn-left', { force: true });
        await expect(page.locator('#btn-start')).toHaveText(/Next Flash/, { timeout: 5000 });
        await expect(page.locator('#score-text')).toContainText('Total: 1');

        await openSheet(page);
        await page.click('#select-preset-mode .preset-card[data-value="blitz"]');
        await page.click('#btn-close-settings');
        await expect(page.locator('#score-text')).toContainText('Total: 0');
    });
});
