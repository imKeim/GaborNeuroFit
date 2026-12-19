/**
 * @file fluid-chips.spec.ts
 * @description Regression gate for score-chip geometry: every chip should hug its
 * content and move smoothly when the content changes, and rolling digits must sit on
 * the same text baseline as the literal characters next to them.
 */

import { test, expect, type Page } from '@playwright/test';

test.describe('scoreboard chips: fluid widths and text baseline', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'scoreboard geometry is verified on Chromium');

    async function startSynoptophore(page: Page): Promise<void> {
        await page.goto('/?mode=synoptophore');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'synoptophore');
        await page.locator('#btn-start').click({ force: true });
        await expect(page.locator('#btn-start')).toHaveText(/Lock Fusion/);
        await page.evaluate(() => document.fonts?.ready);
    }

    async function tapArena(page: Page, nx: number, ny: number): Promise<void> {
        const box = await page.locator('#container').boundingBox();
        if (!box) throw new Error('arena is not laid out');
        await page.mouse.move(box.x + box.width * nx, box.y + box.height * ny);
        await page.mouse.down();
        await page.mouse.up();
    }

    async function chipGeometry(page: Page): Promise<Record<string, { width: number; natural: number; minWidth: string }>> {
        return page.evaluate(() => {
            const ids = ['badge-prism-x', 'badge-prism-y', 'badge-synop-score'];
            const result: Record<string, { width: number; natural: number; minWidth: string }> = {};
            for (const id of ids) {
                const host = document.getElementById(id)!;
                const natural = (() => {
                    const clone = host.cloneNode(true) as HTMLElement;
                    clone.style.position = 'absolute';
                    clone.style.left = '-9999px';
                    clone.style.top = '0';
                    clone.style.visibility = 'hidden';
                    clone.style.width = 'max-content';
                    clone.style.minWidth = '0';
                    host.parentElement!.appendChild(clone);
                    const width = clone.getBoundingClientRect().width;
                    clone.remove();
                    return width;
                })();
                result[id] = {
                    width: host.getBoundingClientRect().width,
                    natural,
                    minWidth: getComputedStyle(host).minWidth,
                };
            }
            return result;
        });
    }

    test('synoptophore chips fit their content instead of min-width slots', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await startSynoptophore(page);
        const desktop = await chipGeometry(page);
        for (const [id, chip] of Object.entries(desktop)) {
            expect(Math.abs(chip.width - chip.natural), id).toBeLessThan(0.75);
        }
        expect(desktop['badge-prism-x'].natural).toBeLessThan(120);
        expect(desktop['badge-synop-score'].natural).toBeLessThan(56);

        for (const viewport of [
            { width: 390, height: 844 },
            { width: 320, height: 700 },
        ]) {
            await page.setViewportSize(viewport);
            // The narrow layout uses fluid type/chip sizes; let the width snap settle
            // before comparing the natural widths.
            await page.waitForTimeout(420);
            const geometry = await chipGeometry(page);
            for (const [id, chip] of Object.entries(geometry)) {
                expect(Math.abs(chip.width - chip.natural), `${viewport.width}:${id}`).toBeLessThan(0.75);
                expect(['auto', '0px'], `${viewport.width}:${id}`).toContain(chip.minWidth);
            }
            const fits = await page.evaluate(() => {
                const board = document.getElementById('score-board')!.getBoundingClientRect();
                const row = document.getElementById('synop-indicators')!.getBoundingClientRect();
                return { left: row.left - board.left, right: board.right - row.right };
            });
            expect(fits.left, `${viewport.width}:left`).toBeGreaterThanOrEqual(-0.5);
            expect(fits.right, `${viewport.width}:right`).toBeGreaterThanOrEqual(-0.5);
        }
    });

    test('a synoptophore chip animates its width when a signed value changes length', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await startSynoptophore(page);
        const before = (await chipGeometry(page))['badge-prism-x'].width;

        await page.evaluate(() => {
            const host = document.getElementById('badge-prism-x')!;
            const samples: number[] = [];
            const started = performance.now();
            (window as unknown as { __chipSamples: number[] }).__chipSamples = samples;
            const tick = () => {
                samples.push(host.getBoundingClientRect().width);
                if (performance.now() - started < 600) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        });

        await tapArena(page, 0.1, 0.5);
        await expect(page.locator('#badge-prism-x')).toContainText('-1px');
        await expect
            .poll(() => page.evaluate(() => (window as unknown as { __chipSamples: number[] }).__chipSamples.length))
            .toBeGreaterThan(2);
        await page.waitForTimeout(450);

        const after = await page.evaluate(() => {
            const samples = (window as unknown as { __chipSamples: number[] }).__chipSamples;
            const host = document.getElementById('badge-prism-x')!;
            const clone = host.cloneNode(true) as HTMLElement;
            clone.style.position = 'absolute';
            clone.style.left = '-9999px';
            clone.style.top = '0';
            clone.style.visibility = 'hidden';
            clone.style.width = 'max-content';
            clone.style.minWidth = '0';
            host.parentElement!.appendChild(clone);
            const natural = clone.getBoundingClientRect().width;
            clone.remove();
            return { samples, finalWidth: host.getBoundingClientRect().width, natural };
        });

        expect(after.finalWidth).toBeGreaterThan(before + 3);
        expect(Math.abs(after.finalWidth - after.natural)).toBeLessThan(0.75);
        expect(
            after.samples.some((width) => width > Math.min(before, after.finalWidth) + 0.5 && width < Math.max(before, after.finalWidth) - 0.5),
            `expected an in-between width, got ${after.samples.map((w) => w.toFixed(1)).join(', ')}`
        ).toBe(true);
    });

    test('initial load and a mode switch settle chips without a width transition', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/');
        await page.evaluate(() => document.fonts?.ready);
        await page.waitForTimeout(120);
        expect(await page.evaluate(() => document.getAnimations().filter((a) => (a as CSSTransition).transitionProperty === 'width').length)).toBe(0);

        await page.locator('#btn-settings').click();
        await expect(page.locator('#settings-modal')).toHaveCSS('opacity', '1');
        await page.locator('#settings-tab-synop').click();
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'synoptophore');
        await page.locator('#btn-close-settings').click();
        await page.waitForTimeout(40);
        expect(await page.evaluate(() => document.getAnimations().filter((a) => (a as CSSTransition).transitionProperty === 'width').length)).toBe(0);

        const geometry = await chipGeometry(page);
        for (const [id, chip] of Object.entries(geometry)) {
            expect(Math.abs(chip.width - chip.natural), id).toBeLessThan(0.75);
        }
    });

    test('worst-case signed prism values still fit at 320px without changing row height', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 700 });
        await startSynoptophore(page);
        const boardHeight = () => page.locator('#score-board').evaluate((el) => el.getBoundingClientRect().height);
        const beforeHeight = await boardHeight();

        const box = await page.locator('#container').boundingBox();
        if (!box) throw new Error('arena is not laid out');
        await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.1);
        await page.mouse.down();
        await page.waitForTimeout(3200);
        await page.mouse.up();
        await expect(page.locator('#badge-prism-x')).toContainText('+50px');
        await expect(page.locator('#badge-prism-y')).toContainText('-50px');
        await page.waitForTimeout(320);

        const fit = await page.evaluate(() => {
            const board = document.getElementById('score-board')!.getBoundingClientRect();
            const row = document.getElementById('synop-indicators')!.getBoundingClientRect();
            return {
                left: row.left - board.left,
                right: board.right - row.right,
                height: board.height,
            };
        });
        expect(fit.left).toBeGreaterThanOrEqual(-0.5);
        expect(fit.right).toBeGreaterThanOrEqual(-0.5);
        expect(Math.abs(fit.height - beforeHeight)).toBeLessThan(0.5);
    });

    test('reduced motion removes the chip width transition', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 1280, height: 900 });
        await startSynoptophore(page);
        const before = (await chipGeometry(page))['badge-prism-x'].width;

        const transitions = await page.evaluate(() => ({
            badge: getComputedStyle(document.getElementById('badge-prism-x')!).transitionProperty,
            slot: getComputedStyle(document.querySelector('.outcome-slot')!).transitionProperty,
        }));
        expect(transitions.badge).toBe('none');
        expect(transitions.slot).toBe('none');

        await tapArena(page, 0.1, 0.5);
        await expect(page.locator('#badge-prism-x')).toContainText('-1px');
        await expect.poll(async () => (await chipGeometry(page))['badge-prism-x'].width).toBeGreaterThan(before + 3);
        expect(await page.evaluate(() => document.getAnimations().filter((a) => (a as CSSTransition).transitionProperty === 'width').length)).toBe(0);
    });

    test('the outcome chip takes the active label width and morphs between answers', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.addInitScript(() => {
            // Static Gabor angle 40deg > 0: left is wrong, right is correct on every trial.
            Math.random = () => 0.75;
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { lang: 'ru' },
                    gabor: { static: true, autoAdvance: false },
                })
            );
        });
        await page.goto('/');
        await page.evaluate(() => document.fonts?.ready);
        const start = page.locator('#btn-start');
        await start.click({ force: true });
        await expect(start).toHaveText(/Повторить вспышку/);

        await page.click('#btn-left');
        const outcome = page.locator('#outcome-state');
        await expect(outcome).toBeVisible();
        await expect(outcome.locator('.outcome-state__layer--error')).toHaveClass(/is-active/);
        await page.waitForTimeout(320);

        const wrong = await page.evaluate(() => {
            const slot = document.querySelector('.outcome-slot')!;
            const measure = document.querySelector('.outcome-measure .outcome-state--error')!;
            const measureSuccess = document.querySelector('.outcome-measure .outcome-state--success')!;
            return {
                slot: slot.getBoundingClientRect().width,
                label: measure.getBoundingClientRect().width,
                correctLabel: measureSuccess.getBoundingClientRect().width,
            };
        });
        expect(Math.abs(wrong.slot - wrong.label)).toBeLessThan(0.75);
        expect(wrong.label).toBeGreaterThan(wrong.correctLabel + 8);

        await start.click({ force: true });
        await expect(start).toHaveText(/Повторить вспышку/);
        await page.evaluate(() => {
            const slot = document.querySelector('.outcome-slot')!;
            const samples: number[] = [];
            const started = performance.now();
            (window as unknown as { __outcomeSamples: number[] }).__outcomeSamples = samples;
            const tick = () => {
                samples.push(slot.getBoundingClientRect().width);
                if (performance.now() - started < 650) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        });
        await page.click('#btn-right');
        await expect(outcome.locator('.outcome-state__layer--success')).toHaveClass(/is-active/);
        await page.waitForTimeout(420);
        const correct = await page.evaluate(() => {
            const slot = document.querySelector('.outcome-slot')!;
            const measure = document.querySelector('.outcome-measure .outcome-state--success')!;
            const samples = (window as unknown as { __outcomeSamples: number[] }).__outcomeSamples;
            return { slot: slot.getBoundingClientRect().width, label: measure.getBoundingClientRect().width, samples };
        });
        expect(Math.abs(correct.slot - correct.label)).toBeLessThan(0.75);
        expect(correct.slot).toBeLessThan(wrong.slot - 8);
        expect(
            correct.samples.some((width) => width > correct.slot + 0.5 && width < wrong.slot - 0.5),
            `expected a mid-morph width, got ${correct.samples.map((w) => w.toFixed(1)).join(', ')}`
        ).toBe(true);
    });

    test('rolling digits share the baseline of the surrounding text', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });

        await page.goto('/?mode=gabor');
        await page.evaluate(() => document.fonts?.ready);
        await expect(page.locator('#current-level')).toBeVisible();

        const gabor = await page.evaluate(() => {
            const probe = () => {
                const span = document.createElement('span');
                span.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
                return span;
            };
            const badge = document.getElementById('current-level')!.closest('.badge')!;
            const cell = badge.querySelector('.roll-cell')!;
            const digitProbe = probe();
            cell.appendChild(digitProbe);
            const digitBaseline = digitProbe.getBoundingClientRect().bottom;
            digitProbe.remove();

            const walker = document.createTreeWalker(badge, NodeFilter.SHOW_TEXT);
            let textHost: HTMLElement | null = null;
            let node: Node | null;
            while ((node = walker.nextNode())) {
                if (node.textContent?.includes('/5')) {
                    textHost = node.parentElement;
                    break;
                }
            }
            if (!textHost) throw new Error('no /5 text in the stage chip');
            const textProbe = probe();
            textHost.appendChild(textProbe);
            const textBaseline = textProbe.getBoundingClientRect().bottom;
            textProbe.remove();
            return { digitBaseline, textBaseline };
        });
        expect(Math.abs(gabor.digitBaseline - gabor.textBaseline)).toBeLessThan(0.5);

        await page.goto('/?mode=synoptophore');
        await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'synoptophore');
        await page.locator('#btn-start').click({ force: true });
        await expect(page.locator('#btn-start')).toHaveText(/Lock Fusion/);
        await page.evaluate(() => document.fonts?.ready);

        const synop = await page.evaluate(() => {
            const probe = () => {
                const span = document.createElement('span');
                span.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
                return span;
            };
            const badge = document.getElementById('badge-prism-x')!;
            const rolls = [...badge.querySelectorAll<HTMLElement>('.roll-number')];
            const pixelRoll = rolls.find((roll) => roll.closest('strong'))!;
            const deltaRoll = rolls.find((roll) => roll.textContent?.includes('Δ'))!;
            const baselineOfRoll = (roll: HTMLElement) => {
                const cell = roll.querySelector('.roll-cell')!;
                const p = probe();
                cell.appendChild(p);
                const bottom = p.getBoundingClientRect().bottom;
                p.remove();
                return bottom;
            };
            const textHost = pixelRoll.closest('strong')!.parentElement!;
            const p = probe();
            textHost.appendChild(p);
            const textBaseline = p.getBoundingClientRect().bottom;
            p.remove();
            return {
                pixel: baselineOfRoll(pixelRoll),
                delta: baselineOfRoll(deltaRoll),
                text: textBaseline,
            };
        });
        expect(Math.abs(synop.pixel - synop.text)).toBeLessThan(0.5);
        expect(Math.abs(synop.delta - synop.text)).toBeLessThan(0.5);
    });

    test('rolling digits release the animated transform once the roll finishes', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({
                    version: 2,
                    system: { lang: 'en', mode: 'synoptophore' },
                    gabor: { timerLimitMinutes: 1 },
                })
            );
        });
        await startSynoptophore(page);

        const rollingDigits = (scope: string) =>
            page.evaluate((selector) => {
                const cells = [...document.querySelectorAll(`${selector} .roll-cell`)].filter((cell) =>
                    /roll-cell--(up|down)/.test(cell.className)
                );
                return cells.map((cell) => ({
                    cls: cell.className,
                    transform: getComputedStyle(cell.querySelector('.roll-glyph') as Element).transform,
                    beforeOpacity: getComputedStyle(cell, '::before').opacity,
                }));
            }, scope);

        // A scoreboard nudge rolls the prism X/Y digits.
        await tapArena(page, 0.1, 0.5);
        await expect(page.locator('#badge-prism-x')).toContainText('-1px');
        await page.waitForTimeout(350);
        const scoreDigits = await rollingDigits('#score-board');
        expect(scoreDigits.length).toBeGreaterThan(0);
        for (const digit of scoreDigits) {
            expect(digit.transform).toBe('none');
            expect(digit.beforeOpacity).toBe('0');
        }

        // The timer capsule rolls once per second with its own 120 ms duration.
        const readout = page.locator('.timer-capsule__readout');
        await expect(readout).toHaveAttribute('aria-label', /01:00/);
        await page.locator('#btn-timer-toggle').click();
        await expect(readout).not.toHaveAttribute('aria-label', /01:00/, { timeout: 2500 });
        await page.waitForTimeout(350);
        const timerDigits = await rollingDigits('#timer-capsule');
        expect(timerDigits.length).toBeGreaterThan(0);
        for (const digit of timerDigits) {
            expect(digit.transform).toBe('none');
            expect(digit.beforeOpacity).toBe('0');
        }
    });
});
