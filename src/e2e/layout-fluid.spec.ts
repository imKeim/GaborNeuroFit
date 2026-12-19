/**
 * @file layout-fluid.spec.ts
 * @description Narrow-layout acceptance: two fixed rows (outcome + score, then
 * chips) with continuously fluid chip/text sizing from the 320 px floor to the
 * 660 px handoff, enough air for the preparation halo, and a hard minimum shell
 * size so shrinking the browser cannot collapse the arena.
 */

import { test, expect, type Page } from '@playwright/test';

const GABOR_FIXTURE = {
    version: 2,
    system: { lang: 'en', mode: 'gabor' },
    gabor: { static: true, autoAdvance: false, timerLimitMinutes: 5 },
};

async function bootGabor(page: Page): Promise<void> {
    await page.addInitScript((fixture) => {
        Math.random = () => 0.75;
        localStorage.setItem('gnf.settings.v2', JSON.stringify(fixture));
    }, GABOR_FIXTURE);
    await page.goto('/?mode=gabor');
    await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'gabor');
    await settle(page);
}

async function settle(page: Page): Promise<void> {
    await page.evaluate(async () => {
        await document.fonts?.ready;
        await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });
    });
    await page.waitForTimeout(50);
}

test.describe('fluid two-row narrow layout', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'layout geometry runs on Chromium');

    test('chips and text scale continuously in two rows from 320 to 660 px', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 800 });
        await bootGabor(page);

        const measure = () =>
            page.evaluate(() => {
                const board = document.getElementById('score-board')!;
                const score = document.getElementById('score-text')!;
                const chips = document.getElementById('score-chips')!;
                const panel = document.getElementById('indicators')!;
                const badge = panel.querySelector('.badge') as HTMLElement;
                const badges = Array.from(panel.querySelectorAll<HTMLElement>('.badge'));
                const rect = (el: Element) => el.getBoundingClientRect();
                const badgeStyle = getComputedStyle(badge);
                const scoreStyle = getComputedStyle(score);
                return {
                    font: Number.parseFloat(badgeStyle.fontSize),
                    height: rect(badge).height,
                    padding: Number.parseFloat(badgeStyle.paddingLeft),
                    gap: Number.parseFloat(getComputedStyle(panel).gap),
                    scoreFont: Number.parseFloat(scoreStyle.fontSize),
                    scoreBottom: rect(score).bottom,
                    panelTop: rect(panel).top,
                    panelHeight: rect(panel).height,
                    badgeTops: badges.map((item) => +rect(item).top.toFixed(2)),
                    fitScale: Number.parseFloat(chips.style.getPropertyValue('--row-scale') || '1'),
                    chipsOverflow: chips.scrollWidth - chips.clientWidth,
                    boardOverflow: board.scrollWidth - board.clientWidth,
                    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                };
            });

        const widths = [320, 360, 390, 412, 480, 500, 571, 600, 640, 660];
        const samples = [];
        for (const width of widths) {
            await page.setViewportSize({ width, height: 800 });
            await settle(page);
            const sample = await measure();
            samples.push({ width, ...sample });
            const label = `${width}px`;
            expect(sample.scoreBottom, `${label}: score sits on the first row`).toBeLessThanOrEqual(
                sample.panelTop + 2
            );
            expect(sample.fitScale, `${label}: idle chips need no fit shrink`).toBeCloseTo(1, 2);
            expect(sample.boardOverflow, `${label}: board content fits`).toBeLessThanOrEqual(1);
            expect(sample.chipsOverflow, `${label}: chip row fits`).toBeLessThanOrEqual(1);
            expect(sample.overflowX, `${label}: no horizontal page scroll`).toBeLessThanOrEqual(0);
            expect(new Set(sample.badgeTops).size, `${label}: chips stay on one line`).toBe(1);
            expect(sample.panelHeight, `${label}: chip row hugs one line`).toBeLessThan(sample.height + 2);
        }

        for (let i = 1; i < samples.length; i++) {
            const previous = samples[i - 1];
            const current = samples[i];
            for (const key of ['font', 'height', 'padding', 'gap', 'scoreFont'] as const) {
                expect(current[key], `${current.width}: ${key} grows continuously`).toBeGreaterThanOrEqual(
                    previous[key] - 0.05
                );
                expect(current[key] - previous[key], `${current.width}: ${key} has no jump`).toBeLessThan(
                    1.1
                );
            }
        }
        const first = samples[0];
        const last = samples[samples.length - 1];
        expect(last.font).toBeGreaterThan(first.font + 2);
        expect(last.height).toBeGreaterThan(first.height + 2.5);
        expect(last.scoreFont).toBeGreaterThan(first.scoreFont + 1.5);

        // The 660 px narrow handoff matches the desktop scoreboard sizes so the
        // mode switch at 661 px introduces no typographic jump.
        await page.setViewportSize({ width: 661, height: 800 });
        await settle(page);
        const desktop = await measure();
        expect(desktop.font).toBeCloseTo(last.font, 1);
        expect(desktop.height).toBeCloseTo(last.height, 0);
        expect(desktop.padding).toBeCloseTo(last.padding, 1);
        expect(desktop.gap).toBeCloseTo(last.gap, 1);
        expect(desktop.scoreFont).toBeCloseTo(last.scoreFont, 1);
    });

    test('outcome stays on the second row beside the chips and shrinks the row to fit', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 800 });
        await bootGabor(page);
        await page.locator('#btn-start').click({ force: true });
        await expect(page.locator('#btn-start')).toHaveText(/Re-Flash/, { timeout: 4000 });
        await expect(page.locator('#mode-status-bar')).not.toHaveClass(/hint-mode/, { timeout: 3000 });
        // Static Gabor 40deg: left is the wrong (longer) label in both locales.
        await page.locator('#btn-left').click();
        await expect(page.locator('#outcome-state')).toBeVisible();
        await expect(page.locator('#container')).not.toHaveClass(/success-pulse|error-shake/);
        await settle(page);

        const read = () =>
            page.evaluate(() => {
                const board = document.getElementById('score-board')!;
                const chips = document.getElementById('score-chips')!;
                const score = document.getElementById('score-text')!;
                const slot = document.querySelector('.outcome-slot')!;
                const panel = document.getElementById('indicators')!;
                const badge = panel.querySelector('.badge') as HTMLElement;
                const rect = (el: Element) => el.getBoundingClientRect();
                const slotRect = rect(slot);
                const panelRect = rect(panel);
                return {
                    scale: Number.parseFloat(chips.style.getPropertyValue('--row-scale') || '1'),
                    scoreBottom: rect(score).bottom,
                    slotTop: slotRect.top,
                    slotCy: slotRect.top + slotRect.height / 2,
                    slotRight: slotRect.right,
                    panelCy: panelRect.top + panelRect.height / 2,
                    panelLeft: panelRect.left,
                    panelRight: panelRect.right,
                    boardLeft: rect(board).left,
                    boardRight: rect(board).right,
                    chipHeight: rect(badge).height,
                    chipsOverflow: chips.scrollWidth - chips.clientWidth,
                    boardOverflow: board.scrollWidth - board.clientWidth,
                    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                };
            });

        let cramped = 0;
        for (const width of [320, 340, 360, 390, 412, 480, 571, 600, 660]) {
            await page.setViewportSize({ width, height: 800 });
            await settle(page);
            const sample = await read();
            const label = `${width}px`;
            expect(sample.scoreBottom, `${label}: score stays on row one`).toBeLessThanOrEqual(
                sample.slotTop + 2
            );
            expect(sample.slotCy, `${label}: outcome shares the chip row`).toBeCloseTo(
                sample.panelCy,
                0
            );
            expect(sample.slotRight, `${label}: outcome sits left of the chips`).toBeLessThanOrEqual(
                sample.panelLeft + 0.6
            );
            expect(sample.panelLeft, `${label}: row starts inside the board`).toBeGreaterThanOrEqual(
                sample.boardLeft
            );
            expect(sample.panelRight, `${label}: row ends inside the board`).toBeLessThanOrEqual(
                sample.boardRight + 0.5
            );
            expect(sample.chipsOverflow, `${label}: fitted row does not overflow`).toBeLessThanOrEqual(1);
            expect(sample.boardOverflow, `${label}: board does not overflow`).toBeLessThanOrEqual(1);
            expect(sample.overflowX, `${label}: no page scroll`).toBeLessThanOrEqual(0);
            expect(sample.scale, `${label}: fit scale never grows the row`).toBeLessThanOrEqual(1.001);
            if (width === 320) {
                expect(sample.scale, '320 px shrinks the row to fit').toBeLessThan(0.95);
                expect(sample.scale, '320 px stays readable').toBeGreaterThan(0.8);
                expect(sample.chipHeight, '320 px chips are actually smaller').toBeLessThan(21);
                cramped = sample.scale;
            }
            if (width === 660) {
                expect(sample.scale, '660 px has ample room for the full row').toBeGreaterThan(0.99);
                expect(sample.chipHeight, '660 px chips keep desktop height').toBeCloseTo(26, 0);
            }
        }
        expect(cramped).toBeLessThan(0.95);
    });

    test('keeps balanced air around the square for the preparation halo', async ({ page }) => {
        for (const viewport of [
            { width: 320, height: 568 },
            { width: 360, height: 640 },
            { width: 412, height: 839 },
            { width: 571, height: 763 },
            { width: 660, height: 640 },
        ]) {
            await page.setViewportSize(viewport);
            await bootGabor(page);
            const geometry = await page.evaluate(() => {
                const bar = document.getElementById('top-bar')!.getBoundingClientRect();
                const arena = document.getElementById('container')!.getBoundingClientRect();
                const board = document.getElementById('score-board')!.getBoundingClientRect();
                const halo = getComputedStyle(document.getElementById('workspace')!, '::before').width;
                return {
                    arena: arena.width,
                    arenaHeight: arena.height,
                    topGap: arena.top - bar.bottom,
                    bottomGap: board.top - arena.bottom,
                    haloOut: (Number.parseFloat(halo) - arena.width) / 2,
                };
            });
            const label = `${viewport.width}x${viewport.height}`;
            expect(geometry.arena, `${label}: arena stays playable`).toBeGreaterThanOrEqual(260);
            expect(Math.abs(geometry.arena - geometry.arenaHeight), `${label}: square`).toBeLessThan(0.6);
            expect(geometry.topGap, `${label}: top gap equals bottom gap`).toBeCloseTo(
                geometry.bottomGap,
                0
            );
            expect(geometry.topGap, `${label}: air outside the halo`).toBeGreaterThanOrEqual(
                geometry.haloOut + 2
            );
            expect(geometry.haloOut, `${label}: halo hug`).toBeCloseTo(6, 1);
        }
    });

    test('a too-small window shows the minimum-size shield instead of collapsing the arena', async ({ page }) => {
        await page.setViewportSize({ width: 280, height: 420 });
        await bootGabor(page);
        const shield = await page.evaluate(() => {
            const blocker = document.getElementById('min-size-blocker')!;
            const rect = blocker.getBoundingClientRect();
            return {
                display: getComputedStyle(blocker).display,
                text: document.getElementById('min-size-text')?.textContent ?? '',
                markSrc: document.querySelector('#min-size-mark img.emoji')?.getAttribute('src') ?? '',
                laptopSrc: document.querySelector('#min-size-text img.emoji')?.getAttribute('src') ?? '',
                laptopAlt: document.querySelector('#min-size-text img.emoji')?.getAttribute('alt') ?? '',
                markRect: (() => {
                    const mark = document.getElementById('min-size-mark')!.getBoundingClientRect();
                    return [mark.width, mark.height];
                })(),
                width: rect.width,
                height: rect.height,
                viewport: [window.innerWidth, window.innerHeight],
                scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                scrollY: document.documentElement.scrollHeight - document.documentElement.clientHeight,
                zIndex: Number(getComputedStyle(blocker).zIndex),
            };
        });
        expect(shield.display, 'shield is shown below the minimum').toBe('flex');
        expect(shield.text, 'notice names the minimum size').toContain('320×568');
        expect(shield.laptopSrc, 'notice uses the local Twemoji laptop asset').toMatch(/1f4bb\.svg$/);
        expect(shield.laptopAlt, 'Twemoji laptop keeps its emoji alt text').toBe('💻');
        expect(shield.markSrc, 'shield shows the same nazar mark as the rotate screen').toMatch(/1f9ff\.svg$/);
        expect(shield.markRect[0], 'nazar mark is visible above the notice').toBeGreaterThan(20);
        expect(shield.width, 'shield spans the viewport width').toBeCloseTo(shield.viewport[0], 0);
        expect(shield.height, 'shield spans the viewport height').toBeCloseTo(shield.viewport[1], 0);
        expect(shield.scrollX, 'no horizontal scrollbar behind the shield').toBeLessThanOrEqual(0);
        expect(shield.scrollY, 'no vertical scrollbar behind the shield').toBeLessThanOrEqual(0);
        expect(shield.zIndex, 'shield sits above every surface').toBeGreaterThan(9000);

        await page.setViewportSize({ width: 320, height: 568 });
        await settle(page);
        // The shell's max-height easing runs 0.4 s after a viewport jump.
        await page.waitForTimeout(450);
        const restored = await page.evaluate(() => {
            const blocker = document.getElementById('min-size-blocker')!;
            const arena = document.getElementById('container')!.getBoundingClientRect();
            return {
                display: getComputedStyle(blocker).display,
                arena: arena.width,
                overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                overflowY: document.documentElement.scrollHeight - document.documentElement.clientHeight,
            };
        });
        expect(restored.display, 'shield disappears at the exact minimum').toBe('none');
        expect(restored.arena, 'arena is usable at the minimum').toBeGreaterThanOrEqual(260);
        expect(restored.overflowX, 'no horizontal scroll at the minimum').toBeLessThanOrEqual(0);
        expect(restored.overflowY, 'no vertical scroll at the minimum').toBeLessThanOrEqual(0);
    });

    test('the wordmark morphs between full name, initials and the nazar on resize', async ({ page }) => {
        await page.setViewportSize({ width: 700, height: 700 });
        await bootGabor(page);
        await expect.poll(() => page.evaluate(() => document.getElementById('app-title')!.classList.contains('brand-ready'))).toBe(true);
        const fullWidth = await page.evaluate(
            () => document.querySelector('#app-title .brand-name')!.getBoundingClientRect().width
        );

        const sampleDuring = (duration: number) =>
            page.evaluate(
                (ms) =>
                    new Promise<Array<{ width: number; full: number; short: number; overflowX: number }>>((resolve) => {
                        const title = document.getElementById('app-title')!;
                        const name = title.querySelector('.brand-name') as HTMLElement;
                        const full = name.querySelector('.brand-name__full') as HTMLElement;
                        const short = name.querySelector('.brand-name__short') as HTMLElement;
                        const samples: Array<{ width: number; full: number; short: number; overflowX: number }> = [];
                        const started = performance.now();
                        const tick = (): void => {
                            samples.push({
                                width: name.getBoundingClientRect().width,
                                full: Number(getComputedStyle(full).opacity),
                                short: Number(getComputedStyle(short).opacity),
                                overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                            });
                            if (performance.now() - started < ms) requestAnimationFrame(tick);
                            else resolve(samples);
                        };
                        requestAnimationFrame(tick);
                    }),
                duration
            );

        const fullToShort = sampleDuring(900);
        await page.setViewportSize({ width: 640, height: 700 });
        const toShort = await fullToShort;
        await page.waitForTimeout(80);
        expect(toShort.some((s) => s.width > 40 && s.width < fullWidth - 8)).toBe(true);
        expect(toShort.some((s) => s.full > 0.05 && s.full < 0.95)).toBe(true);
        expect(toShort.some((s) => s.short > 0.05 && s.short < 0.95)).toBe(true);
        expect(toShort.every((s) => s.overflowX <= 0)).toBe(true);

        const shortWidth = await page.evaluate(
            () => document.querySelector('#app-title .brand-name')!.getBoundingClientRect().width
        );
        const shortToMark = sampleDuring(900);
        await page.setViewportSize({ width: 360, height: 640 });
        const toMark = await shortToMark;
        await page.waitForTimeout(80);
        expect(toMark.some((s) => s.width > 2 && s.width < shortWidth - 2)).toBe(true);
        expect(
            await page.evaluate(() => document.getElementById('app-title')!.classList.contains('brand-mark-only'))
        ).toBe(true);

        const markToShort = sampleDuring(900);
        await page.setViewportSize({ width: 390, height: 844 });
        const fromMark = await markToShort;
        await page.waitForTimeout(80);
        expect(fromMark.some((s) => s.width > 2 && s.width < shortWidth - 2)).toBe(true);
        expect(
            await page.evaluate(() => ({
                compact: document.getElementById('app-title')!.classList.contains('brand-compact'),
                markOnly: document.getElementById('app-title')!.classList.contains('brand-mark-only'),
            }))
        ).toEqual({ compact: true, markOnly: false });
    });

    test('reduced motion snaps the wordmark without intermediate widths', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 700, height: 700 });
        await bootGabor(page);
        const before = await page.evaluate(
            () => document.querySelector('#app-title .brand-name')!.getBoundingClientRect().width
        );
        const sampling = page.evaluate(
            (ms) =>
                new Promise<number[]>((resolve) => {
                    const name = document.querySelector('#app-title .brand-name') as HTMLElement;
                    const samples: number[] = [];
                    const started = performance.now();
                    const tick = (): void => {
                        samples.push(name.getBoundingClientRect().width);
                        if (performance.now() - started < ms) requestAnimationFrame(tick);
                        else resolve(samples);
                    };
                    requestAnimationFrame(tick);
                }),
            500
        );
        await page.setViewportSize({ width: 640, height: 700 });
        const samples = await sampling;
        const after = await page.evaluate(
            () => document.querySelector('#app-title .brand-name')!.getBoundingClientRect().width
        );
        expect(after).toBeLessThan(45);
        expect(samples.some((width) => width > after + 1.5 && width < before - 1.5)).toBe(false);
    });

    test('the brand never ellipsizes on narrow browser windows', async ({ page }) => {
        for (const viewport of [
            { width: 571, height: 763 },
            { width: 600, height: 800 },
            { width: 640, height: 700 },
        ]) {
            await page.setViewportSize(viewport);
            await bootGabor(page);
            const brand = await page.evaluate(() => {
                const title = document.getElementById('app-title')!;
                const name = title.querySelector('.brand-name') as HTMLElement;
                const short = name.querySelector('.brand-name__short') as HTMLElement;
                const bar = document.getElementById('top-bar')!.getBoundingClientRect();
                const controls = document.getElementById('top-controls')!.getBoundingClientRect();
                return {
                    compact: title.classList.contains('brand-compact'),
                    markOnly: title.classList.contains('brand-mark-only'),
                    text: short.textContent?.trim() ?? '',
                    textOverflow: getComputedStyle(name).textOverflow,
                    nameWidth: name.getBoundingClientRect().width,
                    shortWidth: short.getBoundingClientRect().width,
                    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                    controlsInside: controls.right <= bar.right + 0.5,
                };
            });
            const label = `${viewport.width}x${viewport.height}`;
            expect(brand.compact, label).toBe(true);
            expect(brand.markOnly, label).toBe(false);
            expect(brand.text, label).toBe('GNF');
            expect(brand.textOverflow, label).not.toBe('ellipsis');
            expect(brand.nameWidth, label).toBeGreaterThanOrEqual(brand.shortWidth - 0.5);
            expect(brand.overflowX, label).toBeLessThanOrEqual(0);
            expect(brand.controlsInside, label).toBe(true);
        }
    });
});

