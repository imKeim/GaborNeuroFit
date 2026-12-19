/**
 * @file pixel-7.spec.ts
 * @description Phone acceptance at the owner's Pixel 7 dimensions: the compact
 * two-row score panel (outcome + score, then chips) stays still on answer and
 * reset, narrow browser windows share the same two-row layout, and the wider
 * Pomodoro capsule stays unclipped across phone widths. Playwright's Pixel 7
 * descriptor is 412×839 CSS px at DPR 2.625 with touch; 412×915 mirrors the
 * full-screen phone viewport.
 */

import { test, expect, devices, type Page } from '@playwright/test';

interface Box {
    left: number;
    right: number;
    top: number;
    bottom: number;
    width: number;
    height: number;
    cx: number;
    cy: number;
}

interface BoardLayout {
    board: Box;
    score: Box;
    slot: Box;
    state: Box | null;
    indicators: Box;
    arena: Box;
    arenaOffsetTop: number;
    arenaOffsetLeft: number;
    arenaOffsetWidth: number;
    arenaOffsetHeight: number;
    controls: Box;
    slotVisible: boolean;
    outcomeText: string;
    overflowX: number;
}

interface HeaderLayout {
    bar: Box;
    title: Box;
    controls: Box;
    capsule: Box;
    toggle: Box;
    reset: Box;
    readout: Box;
    toggleIcon: Box;
    resetIcon: Box;
    mute: Box;
    contentLeft: number;
    contentRight: number;
    nameText: string;
    nameVisible: boolean;
    nameClipped: boolean;
    nameBoxWidth: number;
    nameTextWidth: number;
    brandCompact: boolean;
    brandMarkOnly: boolean;
    textOverflow: string;
    overflowX: number;
}

const GABOR_FIXTURE = {
    version: 2,
    system: { lang: 'en', mode: 'gabor' },
    gabor: { static: true, autoAdvance: false, timerLimitMinutes: 5 },
};

async function settleLayout(page: Page): Promise<void> {
    await page.evaluate(async () => {
        await document.fonts?.ready;
        await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });
    });
    await page.waitForTimeout(40);
}

async function bootGabor(page: Page): Promise<void> {
    await page.addInitScript((fixture) => {
        // Static Gabor angle 40deg: right is correct on every trial.
        Math.random = () => 0.75;
        localStorage.setItem('gnf.settings.v2', JSON.stringify(fixture));
    }, GABOR_FIXTURE);
    await page.goto('/?mode=gabor');
    await expect(page.locator('#container')).toHaveAttribute('data-app-mode', 'gabor');
    await settleLayout(page);
}

async function armTrial(page: Page): Promise<void> {
    await page.locator('#btn-start').click({ force: true });
    await expect(page.locator('#btn-start')).toHaveText(/Re-Flash/, { timeout: 4000 });
    // The gameplay hint briefly opens the status bar; let it retire and the bar settle
    // before measuring, so only the outcome changes the scoreboard.
    await expect(page.locator('#mode-status-bar')).not.toHaveClass(/hint-mode/, { timeout: 3000 });
    await page.waitForTimeout(260);
}

async function readBoard(page: Page): Promise<BoardLayout> {
    return page.evaluate(() => {
        const box = (selector: string): Box => {
            const element = document.querySelector(selector);
            if (!element) throw new Error(`missing ${selector}`);
            const rect = element.getBoundingClientRect();
            return {
                left: rect.left,
                right: rect.right,
                top: rect.top,
                bottom: rect.bottom,
                width: rect.width,
                height: rect.height,
                cx: rect.left + rect.width / 2,
                cy: rect.top + rect.height / 2,
            };
        };
        const slot = document.querySelector('.outcome-slot')!;
        const arena = document.getElementById('container')!;
        return {
            board: box('#score-board'),
            score: box('#score-text'),
            slot: box('.outcome-slot'),
            state: document.getElementById('outcome-state') ? box('#outcome-state') : null,
            indicators: box('#indicators'),
            arena: box('#container'),
            arenaOffsetTop: arena.offsetTop,
            arenaOffsetLeft: arena.offsetLeft,
            arenaOffsetWidth: arena.offsetWidth,
            arenaOffsetHeight: arena.offsetHeight,
            controls: box('#controls-layout'),
            slotVisible: slot.classList.contains('outcome-slot--visible'),
            outcomeText:
                document.querySelector('.outcome-state__layer.is-active')?.textContent?.trim() ?? '',
            overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
    });
}

async function readHeader(page: Page): Promise<HeaderLayout> {
    return page.evaluate(() => {
        const box = (selector: string): Box => {
            const element = document.querySelector(selector);
            if (!element) throw new Error(`missing ${selector}`);
            const rect = element.getBoundingClientRect();
            return {
                left: rect.left,
                right: rect.right,
                top: rect.top,
                bottom: rect.bottom,
                width: rect.width,
                height: rect.height,
                cx: rect.left + rect.width / 2,
                cy: rect.top + rect.height / 2,
            };
        };
        const title = document.getElementById('app-title')!;
        const name = title.querySelector('.brand-name') as HTMLElement;
        const brandButton = document.getElementById('btn-brand')!;
        const isCompact = title.classList.contains('brand-compact');
        const isMarkOnly = title.classList.contains('brand-mark-only');
        const activeLayer = isMarkOnly
            ? null
            : (title.querySelector(isCompact ? '.brand-name__short' : '.brand-name__full') as HTMLElement);
        const nameBox = name.getBoundingClientRect();
        const nameText = activeLayer ? activeLayer.getBoundingClientRect() : nameBox;
        const brandBox = brandButton.getBoundingClientRect();
        const nameStyle = getComputedStyle(name);

        return {
            bar: box('#top-bar'),
            title: box('#app-title'),
            controls: box('#top-controls'),
            capsule: box('#timer-capsule'),
            toggle: box('#btn-timer-toggle'),
            reset: box('#btn-timer-reset'),
            readout: box('.timer-capsule__readout'),
            toggleIcon: box('#btn-timer-toggle svg'),
            resetIcon: box('#btn-timer-reset svg'),
            mute: box('#btn-mute'),
            contentLeft: brandBox.left,
            contentRight: Math.max(brandBox.right, nameBox.width > 0.5 ? nameBox.right : brandBox.right),
            nameText: isMarkOnly ? 'GNF' : activeLayer?.textContent?.trim() ?? '',
            nameVisible: !isMarkOnly && nameBox.width > 0.5 && Number(nameStyle.opacity) > 0.5,
            nameClipped: Boolean(activeLayer) && nameText.width > nameBox.width + 0.5,
            nameBoxWidth: nameBox.width,
            nameTextWidth: nameText.width,
            brandCompact: isCompact,
            brandMarkOnly: isMarkOnly,
            textOverflow: nameStyle.textOverflow,
            overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
    });
}

test.describe('Pixel 7 phone layout', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'Pixel 7 geometry runs on Chromium');
    const pixel7 = devices['Pixel 7'];
    test.use({
        userAgent: pixel7.userAgent,
        viewport: pixel7.viewport,
        deviceScaleFactor: pixel7.deviceScaleFactor,
        isMobile: pixel7.isMobile,
        hasTouch: pixel7.hasTouch,
    });

    test('keeps the compact two-row scoreboard on Pixel 7 without moving the arena', async ({ page }) => {
        await bootGabor(page);
        await armTrial(page);
        const idle = await readBoard(page);
        expect(idle.slotVisible, 'no outcome before the first answer').toBe(false);
        expect(idle.overflowX, 'no horizontal scroll').toBeLessThanOrEqual(0);

        await page.locator('#btn-right').click();
        await expect(page.locator('#outcome-state')).toBeVisible();
        await expect(page.locator('#container')).not.toHaveClass(/success-pulse|error-shake/);
        await settleLayout(page);
        const after = await readBoard(page);
        expect(after.outcomeText, 'the outcome pill names the answer').toContain('Correct answer');

        // Two rows: score on top, outcome + chips side by side on the second row.
        expect(after.slotVisible).toBe(true);
        expect(after.score.bottom, 'score sits above the outcome row').toBeLessThanOrEqual(
            after.slot.top + 2
        );
        expect(Math.abs(after.slot.cy - after.indicators.cy), 'outcome shares the chip row').toBeLessThan(
            1.5
        );
        expect(after.slot.right, 'outcome sits left of the chips').toBeLessThanOrEqual(
            after.indicators.left + 0.5
        );
        const rowCenter = (after.slot.left + after.indicators.right) / 2;
        expect(Math.abs(rowCenter - after.board.cx), 'outcome + chip group stays centered').toBeLessThan(
            0.8
        );
        expect(after.state?.width ?? 0, 'the outcome pill has its measured width').toBeGreaterThan(60);

        // No third row and no panel growth: the hidden and shown outcome share one row height.
        expect(after.board.height, 'panel height stays constant').toBeCloseTo(idle.board.height, 1);
        expect(after.arena.top, 'arena top stays put').toBeCloseTo(idle.arena.top, 0);
        expect(after.arena.left, 'arena left stays put').toBeCloseTo(idle.arena.left, 0);
        expect(after.arena.width, 'arena width stays put').toBeCloseTo(idle.arena.width, 0);
        expect(after.arena.height, 'arena height stays put').toBeCloseTo(idle.arena.height, 0);
        expect(after.controls.top, 'controls stay put').toBeCloseTo(idle.controls.top, 0);
        expect(after.indicators.top, 'chip row stays put').toBeCloseTo(idle.indicators.top, 0);
        expect(after.overflowX, 'no horizontal scroll after the answer').toBeLessThanOrEqual(0);
    });

    test('hides the outcome inline on block reset without resizing the panel', async ({ page }) => {
        await bootGabor(page);
        await armTrial(page);
        const idle = await readBoard(page);
        await page.locator('#btn-right').click();
        await expect(page.locator('.outcome-state__layer.is-active')).toContainText('Correct answer');
        await page.locator('#btn-settings').click();
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);
        await page.locator('#select-preset-mode .preset-card[data-value="binocular"]').click({ force: true });
        await page.locator('#btn-close-settings').click();
        await expect(page.locator('#settings-modal')).not.toHaveClass(/modal-open/);

        await expect.poll(async () => (await readBoard(page)).slotVisible).toBe(false);
        const restored = await readBoard(page);
        expect(restored.board.height, 'panel returns to its compact height').toBeCloseTo(idle.board.height, 1);
        expect(restored.arena.top).toBeCloseTo(idle.arena.top, 0);
        expect(restored.arena.width).toBeCloseTo(idle.arena.width, 0);
        expect(restored.controls.top).toBeCloseTo(idle.controls.top, 0);
    });

    test('reduced motion keeps the compact panel still while the outcome appears', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await bootGabor(page);
        await armTrial(page);
        const idle = await readBoard(page);
        await page.locator('#btn-right').click();
        await expect(page.locator('.outcome-state__layer.is-active')).toContainText('Correct answer');
        await expect(page.locator('#outcome-state')).toBeVisible();
        await settleLayout(page);
        const after = await readBoard(page);
        const transitions = await page.evaluate(() => ({
            board: getComputedStyle(document.getElementById('score-board')!).transitionProperty,
            slot: getComputedStyle(document.querySelector('.outcome-slot')!).transitionProperty,
        }));

        expect(after.board.height, 'reduced motion does not grow the panel').toBeCloseTo(idle.board.height, 1);
        expect(after.slotVisible).toBe(true);
        expect(after.arena.top).toBeCloseTo(idle.arena.top, 0);
        expect(after.arena.width).toBeCloseTo(idle.arena.width, 0);
        expect(transitions.board).toBe('none');
        expect(transitions.slot).toBe('none');
    });

    test('short phones keep the compact row and a playable arena', async ({ page }) => {
        for (const viewport of [
            { width: 320, height: 568 },
            { width: 360, height: 640 },
            { width: 375, height: 667 },
        ]) {
            await page.setViewportSize(viewport);
            await bootGabor(page);
            await armTrial(page);
            const idle = await readBoard(page);
            await page.locator('#btn-right').click();
            await expect(page.locator('#outcome-state')).toBeVisible();
            await expect(page.locator('#container')).not.toHaveClass(/success-pulse|error-shake/);
            await settleLayout(page);
            const after = await readBoard(page);

            const label = `${viewport.width}x${viewport.height}`;
            expect(after.slotVisible, label).toBe(true);
            expect(after.board.height, `${label}: compact row keeps the panel height`).toBeCloseTo(
                idle.board.height,
                1
            );
            expect(after.arena.width, `${label}: arena width`).toBeCloseTo(idle.arena.width, 0);
            expect(after.arena.height, `${label}: arena height`).toBeCloseTo(idle.arena.height, 0);
            expect(after.arena.top, `${label}: arena top`).toBeCloseTo(idle.arena.top, 0);
            expect(after.arena.width, `${label}: arena stays playable`).toBeGreaterThanOrEqual(260);
            expect(after.board.top, `${label}: panel does not climb over the arena`).toBeGreaterThanOrEqual(
                after.arena.bottom - 0.5
            );
            expect(after.overflowX, `${label}: no horizontal scroll`).toBeLessThanOrEqual(0);
        }
    });

    test('narrow browser windows keep the compact two-row scoreboard and the square', async ({ page }) => {
        for (const viewport of [
            { width: 500, height: 792 },
            { width: 571, height: 763 },
            { width: 600, height: 800 },
            { width: 660, height: 812 },
        ]) {
            await page.setViewportSize(viewport);
            await bootGabor(page);
            await armTrial(page);
            const idle = await readBoard(page);
            await page.locator('#btn-right').click();
            await expect(page.locator('#outcome-state')).toBeVisible();
            await expect(page.locator('#container')).not.toHaveClass(/success-pulse|error-shake/);
            await settleLayout(page);
            const after = await readBoard(page);

            const label = `${viewport.width}x${viewport.height}`;
            expect(after.slotVisible, label).toBe(true);
            expect(after.score.bottom, `${label}: score sits above the outcome row`).toBeLessThanOrEqual(
                after.slot.top + 2
            );
            expect(Math.abs(after.slot.cy - after.indicators.cy), `${label}: outcome shares the chip row`).toBeLessThan(
                1.5
            );
            expect(after.slot.right, `${label}: outcome sits left of the chips`).toBeLessThanOrEqual(
                after.indicators.left + 0.5
            );
            expect(after.board.height, `${label}: no extra row growth`).toBeCloseTo(idle.board.height, 1);
            expect(after.board.top, `${label}: panel stays below the arena`).toBeGreaterThanOrEqual(
                after.arena.bottom - 0.5
            );
            expect(after.arena.width, `${label}: arena width`).toBeCloseTo(idle.arena.width, 0);
            expect(after.arena.height, `${label}: arena height`).toBeCloseTo(idle.arena.height, 0);
            expect(Math.abs(after.arena.width - after.arena.height), `${label}: arena stays square`).toBeLessThan(0.6);
            expect(after.arena.width, `${label}: arena stays large`).toBeGreaterThanOrEqual(360);
            expect(after.overflowX, `${label}: no horizontal scroll`).toBeLessThanOrEqual(0);
        }
    });

    test('fits the wider Pomodoro capsule and a clean header at Pixel 7', async ({ page }) => {
        await bootGabor(page);
        await expect.poll(async () => (await readHeader(page)).nameText).toBe('GNF');
        const phone = await readHeader(page);

        expect(phone.toggle.width, 'toggle target width').toBeGreaterThanOrEqual(23.6);
        expect(phone.toggle.height, 'toggle target height').toBeGreaterThanOrEqual(23.6);
        expect(phone.reset.width, 'reset target width').toBeGreaterThanOrEqual(23.6);
        expect(phone.reset.height, 'reset target height').toBeGreaterThanOrEqual(23.6);
        expect(Math.abs(phone.toggle.width - phone.reset.width), 'capsule buttons match').toBeLessThan(0.6);
        expect(Math.abs(phone.toggle.cy - phone.reset.cy), 'capsule buttons align').toBeLessThan(0.6);
        expect(phone.capsule.width, 'capsule widens on a phone').toBeGreaterThanOrEqual(110);
        expect(phone.capsule.width).toBeLessThanOrEqual(122);
        expect(phone.toggleIcon.width).toBeGreaterThanOrEqual(10.5);
        expect(phone.resetIcon.width).toBeGreaterThanOrEqual(10.5);
        expect(phone.readout.left - phone.toggle.right, 'air after toggle').toBeGreaterThanOrEqual(1.5);
        expect(phone.reset.left - phone.readout.right, 'air before reset').toBeGreaterThanOrEqual(1.5);
        expect(phone.toggle.left - phone.capsule.left, 'capsule inner padding').toBeGreaterThanOrEqual(2.5);
        expect(phone.capsule.right - phone.reset.right, 'capsule trailing padding').toBeGreaterThanOrEqual(2.5);
        expect(phone.capsule.top).toBeGreaterThanOrEqual(phone.bar.top);
        expect(phone.capsule.bottom).toBeLessThanOrEqual(phone.bar.bottom);
        expect(phone.controls.left - phone.contentRight, 'air between brand and pill').toBeGreaterThanOrEqual(
            16
        );
        expect(phone.nameClipped, 'GNF is not clipped').toBe(false);
        expect(phone.brandMarkOnly).toBe(false);
        expect(phone.brandCompact).toBe(true);
        expect(phone.overflowX, 'no horizontal scroll').toBeLessThanOrEqual(0);

        // Full-screen phone viewport matches the owner's screenshot proportions.
        await page.setViewportSize({ width: 412, height: 915 });
        await settleLayout(page);
        const fullScreen = await readHeader(page);
        expect(fullScreen.nameText).toBe('GNF');
        expect(fullScreen.nameClipped).toBe(false);
        expect(fullScreen.toggle.width).toBeGreaterThanOrEqual(23.6);
        expect(fullScreen.reset.width).toBeGreaterThanOrEqual(23.6);
        expect(fullScreen.controls.left - fullScreen.contentRight).toBeGreaterThanOrEqual(16);
        expect(fullScreen.overflowX).toBeLessThanOrEqual(0);

        // Real touch taps drive both capsule controls.
        await page.locator('#btn-timer-toggle').tap();
        await expect(page.locator('#timer-capsule')).toHaveClass(/timer-capsule--active/);
        await page.locator('#btn-timer-reset').tap();
        await expect(page.locator('#timer-capsule')).not.toHaveClass(/timer-capsule--active/);
        await expect(page.locator('.timer-capsule__readout')).toHaveAttribute('aria-label', /05:00/);
    });

    test('keeps the phone header unclipped across widths', async ({ page }) => {
        const sizes = [
            { width: 320, height: 568 },
            { width: 320, height: 700 },
            { width: 340, height: 700 },
            { width: 360, height: 640 },
            { width: 360, height: 800 },
            { width: 375, height: 667 },
            { width: 375, height: 763 },
            { width: 390, height: 844 },
            { width: 412, height: 839 },
            { width: 430, height: 932 },
            { width: 480, height: 800 },
        ];

        for (const viewport of sizes) {
            const label = `${viewport.width}x${viewport.height}`;
            await page.setViewportSize(viewport);
            await bootGabor(page);
            const header = await readHeader(page);

            expect(header.toggle.width, `${label}: capsule toggle target`).toBeGreaterThanOrEqual(23.6);
            expect(header.reset.width, `${label}: capsule reset target`).toBeGreaterThanOrEqual(23.6);
            expect(header.nameClipped, `${label}: brand text is never ellipsized`).toBe(false);
            expect(header.textOverflow, `${label}: the brand slot never uses an ellipsis`).not.toBe(
                'ellipsis'
            );
            expect(
                header.controls.left - header.contentRight,
                `${label}: brand content clears the capsule`
            ).toBeGreaterThanOrEqual(2);
            expect(header.contentLeft, `${label}: brand starts inside the bar`).toBeGreaterThanOrEqual(
                header.bar.left
            );
            expect(header.controls.right, `${label}: controls stay inside the bar`).toBeLessThanOrEqual(
                header.bar.right + 0.5
            );
            expect(header.capsule.top).toBeGreaterThanOrEqual(header.bar.top);
            expect(header.capsule.bottom).toBeLessThanOrEqual(header.bar.bottom);
            expect(header.overflowX, `${label}: no horizontal scroll`).toBeLessThanOrEqual(0);

            if (viewport.width === 340 || (viewport.width === 360 && viewport.height === 800)) {
                expect(header.brandMarkOnly, `${label}: cramped header falls back to the mark`).toBe(true);
                expect(header.nameVisible).toBe(false);
            }
            if (viewport.width === 390 || viewport.width === 412) {
                expect(header.brandMarkOnly, `${label}: GNF still fits`).toBe(false);
                expect(header.nameText).toBe('GNF');
            }
            if (viewport.width === 375 && viewport.height === 763) {
                // A 375 CSS px phone at full standalone height: the taller window
                // must not grow the round controls out of the wordmark's budget.
                expect(header.brandMarkOnly, `${label}: GNF fits at standalone height`).toBe(false);
                expect(header.nameText).toBe('GNF');
            }
        }
    });
});
