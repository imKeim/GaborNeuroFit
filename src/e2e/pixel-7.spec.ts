/**
 * @file pixel-7.spec.ts
 * @description Phone acceptance at the owner's Pixel 7 dimensions: the score panel
 * stacks score → outcome → chips and unfolds upward on tall portrait phones without
 * moving the arena, short phones keep the compact row, and the wider Pomodoro capsule
 * stays unclipped across phone widths. Playwright's Pixel 7 descriptor is 412×839 CSS
 * px at DPR 2.625 with touch; 412×915 mirrors the full-screen phone viewport.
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
    overflowX: number;
}

interface FrameSample {
    t: number;
    boardHeight: number;
    boardTop: number;
    boardBottom: number;
    arenaOffsetTop: number;
    arenaOffsetLeft: number;
    arenaOffsetWidth: number;
    arenaOffsetHeight: number;
    controlsTop: number;
}

const GABOR_FIXTURE = {
    version: 2,
    system: { lang: 'en', mode: 'gabor' },
    gabor: { static: true, autoAdvance: false, timerLimitMinutes: 5 },
};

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

async function settleLayout(page: Page): Promise<void> {
    await page.evaluate(async () => {
        await document.fonts?.ready;
        await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });
    });
}

async function armTrial(page: Page): Promise<void> {
    await page.locator('#btn-start').click({ force: true });
    await expect(page.locator('#btn-start')).toHaveText(/Re-Flash/, { timeout: 4000 });
    // The gameplay hint briefly opens the status bar; let it retire and the bar settle
    // before measuring, so only the outcome row moves the scoreboard.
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
        const titleRange = document.createRange();
        titleRange.selectNodeContents(title);
        const titleContent = titleRange.getBoundingClientRect();
        const nameRange = document.createRange();
        nameRange.selectNodeContents(name);
        const nameText = nameRange.getBoundingClientRect();
        const nameBox = name.getBoundingClientRect();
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
            contentLeft: titleContent.left,
            contentRight: titleContent.right,
            nameText: name.textContent?.trim() ?? '',
            nameVisible: nameStyle.display !== 'none',
            nameClipped: nameStyle.display !== 'none' && name.scrollWidth > name.clientWidth + 0.5,
            nameBoxWidth: nameBox.width,
            nameTextWidth: nameText.width,
            brandCompact: title.classList.contains('brand-compact'),
            brandMarkOnly: title.classList.contains('brand-mark-only'),
            overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
    });
}

async function startSampling(page: Page, durationMs = 560): Promise<void> {
    await page.evaluate((duration) => {
        const board = document.getElementById('score-board')!;
        const arena = document.getElementById('container')!;
        const controls = document.getElementById('controls-layout')!;
        const samples: FrameSample[] = [];
        (window as unknown as { __pixel7Samples: FrameSample[] }).__pixel7Samples = samples;
        const started = performance.now();
        const tick = (): void => {
            const boardRect = board.getBoundingClientRect();
            const controlsRect = controls.getBoundingClientRect();
            samples.push({
                t: +(performance.now() - started).toFixed(1),
                boardHeight: +boardRect.height.toFixed(2),
                boardTop: +boardRect.top.toFixed(2),
                boardBottom: +boardRect.bottom.toFixed(2),
                arenaOffsetTop: +arena.offsetTop.toFixed(2),
                arenaOffsetLeft: +arena.offsetLeft.toFixed(2),
                arenaOffsetWidth: +arena.offsetWidth.toFixed(2),
                arenaOffsetHeight: +arena.offsetHeight.toFixed(2),
                controlsTop: +controlsRect.top.toFixed(2),
            });
            if (performance.now() - started < duration) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    }, durationMs);
}

async function collectSamples(page: Page): Promise<FrameSample[]> {
    await page.waitForFunction(
        () => {
            const samples = (window as unknown as { __pixel7Samples?: FrameSample[] }).__pixel7Samples;
            return Boolean(samples && samples.length > 0 && samples[samples.length - 1].t >= 500);
        },
        undefined,
        { timeout: 4000 }
    );
    return page.evaluate(() => (window as unknown as { __pixel7Samples: FrameSample[] }).__pixel7Samples);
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

    test('stacks score, outcome and chips and expands the panel without moving the arena', async ({ page }) => {
        await bootGabor(page);
        await armTrial(page);
        const idle = await readBoard(page);

        expect(idle.slotVisible, 'no outcome before the first answer').toBe(false);
        expect(idle.slot.height, 'hidden outcome row takes no height').toBeLessThan(0.75);
        expect(idle.overflowX, 'no horizontal scroll').toBeLessThanOrEqual(0);

        await startSampling(page);
        await page.locator('#btn-right').click();
        await expect(page.locator('#outcome-state')).toBeVisible();
        const samples = await collectSamples(page);
        const after = await readBoard(page);
        expect(after.outcomeText, 'the outcome row names the answer').toContain('Correct answer');

        // Three centered rows: score on top, outcome in the middle, stage/contrast/fire below.
        expect(after.slotVisible).toBe(true);
        expect(after.score.bottom, 'outcome sits below the score line').toBeLessThanOrEqual(
            after.slot.top + 0.6
        );
        expect(after.slot.bottom, 'chips sit below the outcome').toBeLessThanOrEqual(
            after.indicators.top + 0.6
        );
        expect(Math.abs(after.score.cx - after.board.cx), 'score row is centered').toBeLessThan(0.8);
        expect(Math.abs(after.slot.cx - after.board.cx), 'outcome row is centered').toBeLessThan(0.8);
        expect(Math.abs(after.indicators.cx - after.board.cx), 'chip row is centered').toBeLessThan(0.8);
        expect(after.state?.width ?? 0, 'the outcome pill has its measured width').toBeGreaterThan(60);

        // The panel grows upward by one chip row + its gap; bottom edge stays above the controls.
        const growth = after.board.height - idle.board.height;
        expect(growth, 'the panel unfolds one outcome row').toBeGreaterThan(20);
        expect(growth).toBeLessThan(36);
        expect(after.board.bottom, 'panel bottom stays put').toBeCloseTo(idle.board.bottom, 0);
        expect(after.board.top, 'panel top rises into the free gap').toBeLessThan(idle.board.top - 20);
        expect(after.board.top, 'panel keeps air below the arena').toBeGreaterThan(after.arena.bottom + 8);

        // The arena, dock controls and chip row never move or shrink.
        expect(after.arena.top).toBeCloseTo(idle.arena.top, 0);
        expect(after.arena.left).toBeCloseTo(idle.arena.left, 0);
        expect(after.arena.width).toBeCloseTo(idle.arena.width, 0);
        expect(after.arena.height).toBeCloseTo(idle.arena.height, 0);
        expect(after.controls.top).toBeCloseTo(idle.controls.top, 0);
        expect(after.indicators.top).toBeCloseTo(idle.indicators.top, 0);

        // The row unfolds with intermediate frames rather than snapping.
        const moving = samples.filter((sample) => sample.boardHeight > idle.board.height + 1);
        expect(moving.length, 'animation frames are sampled').toBeGreaterThan(1);
        expect(
            moving.some(
                (sample) =>
                    sample.boardHeight > idle.board.height + 2 &&
                    sample.boardHeight < after.board.height - 2
            ),
            'at least one mid-growth frame is visible'
        ).toBe(true);
        for (const sample of moving) {
            expect(sample.boardBottom, 'panel bottom stays anchored while growing').toBeCloseTo(
                idle.board.bottom,
                0
            );
            expect(sample.arenaOffsetTop, 'arena stays still while the panel grows').toBeCloseTo(
                idle.arenaOffsetTop,
                0
            );
            expect(sample.arenaOffsetLeft).toBeCloseTo(idle.arenaOffsetLeft, 0);
            expect(sample.arenaOffsetWidth).toBeCloseTo(idle.arenaOffsetWidth, 0);
            expect(sample.arenaOffsetHeight).toBeCloseTo(idle.arenaOffsetHeight, 0);
            expect(sample.controlsTop).toBeCloseTo(idle.controls.top, 0);
        }
    });

    test('collapses the outcome row back to the idle panel on a block reset', async ({ page }) => {
        await bootGabor(page);
        const idle = await readBoard(page);
        await armTrial(page);
        await page.locator('#btn-right').click();
        await expect(page.locator('.outcome-state__layer.is-active')).toContainText('Correct answer');
        await expect.poll(async () => (await readBoard(page)).board.height).toBeGreaterThan(
            idle.board.height + 20
        );

        await page.locator('#btn-settings').click();
        await expect(page.locator('#settings-modal')).toHaveClass(/modal-open/);
        await page.locator('#select-preset-mode .preset-card[data-value="binocular"]').click({ force: true });
        await page.locator('#btn-close-settings').click();
        await expect(page.locator('#settings-modal')).not.toHaveClass(/modal-open/);

        await expect.poll(async () => (await readBoard(page)).slotVisible).toBe(false);
        const restored = await readBoard(page);
        expect(restored.board.height, 'panel returns to its idle height').toBeCloseTo(idle.board.height, 0);
        expect(restored.slot.height, 'outcome row collapses to zero height').toBeLessThan(0.75);
        expect(restored.arena.top).toBeCloseTo(idle.arena.top, 0);
        expect(restored.arena.width).toBeCloseTo(idle.arena.width, 0);
        expect(restored.controls.top).toBeCloseTo(idle.controls.top, 0);
    });

    test('reduced motion snaps the outcome row without intermediate frames', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await bootGabor(page);
        await armTrial(page);
        const idle = await readBoard(page);

        await startSampling(page, 320);
        await page.locator('#btn-right').click();
        await expect(page.locator('.outcome-state__layer.is-active')).toContainText('Correct answer');
        const after = await readBoard(page);
        const samples = await page.evaluate(
            () =>
                new Promise<FrameSample[]>((resolve) => {
                    const poll = (): void => {
                        const list = (window as unknown as { __pixel7Samples?: FrameSample[] })
                            .__pixel7Samples;
                        if (list && list.length > 0 && list[list.length - 1].t >= 280) resolve(list);
                        else requestAnimationFrame(poll);
                    };
                    poll();
                })
        );
        const transitions = await page.evaluate(() => ({
            board: getComputedStyle(document.getElementById('score-board')!).transitionProperty,
            slot: getComputedStyle(document.querySelector('.outcome-slot')!).transitionProperty,
        }));

        expect(after.board.height - idle.board.height).toBeGreaterThan(20);
        expect(transitions.board).toBe('none');
        expect(transitions.slot).toBe('none');
        for (const sample of samples) {
            const settled =
                Math.abs(sample.boardHeight - idle.board.height) < 0.6 ||
                Math.abs(sample.boardHeight - after.board.height) < 0.6;
            expect(settled, `reduced motion must not show a mid-growth frame (${sample.boardHeight})`).toBe(
                true
            );
        }
    });

    test('short phones keep the compact row and the arena size', async ({ page }) => {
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
            // The arena pulses 4% during feedback; wait for that pulse to settle so the
            // comparison reads the layout box, not the intentional feedback scale.
            await expect(page.locator('#container')).not.toHaveClass(/success-pulse|error-shake/);
            await settleLayout(page);
            const after = await readBoard(page);

            const label = `${viewport.width}x${viewport.height}`;
            expect(after.slotVisible, label).toBe(true);
            expect(after.board.height, `${label}: compact row keeps the panel height`).toBeCloseTo(
                idle.board.height,
                0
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

    test('narrow browser windows get the three rows when there is room', async ({ page }) => {
        for (const viewport of [
            { width: 500, height: 792 },
            { width: 556, height: 812 },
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
            expect(after.score.bottom, `${label}: outcome sits below the score`).toBeLessThanOrEqual(
                after.slot.top + 0.6
            );
            expect(after.slot.bottom, `${label}: chips sit below the outcome`).toBeLessThanOrEqual(
                after.indicators.top + 0.6
            );
            expect(Math.abs(after.slot.cx - after.board.cx), `${label}: outcome centered`).toBeLessThan(0.8);
            expect(after.board.height - idle.board.height, `${label}: panel grows`).toBeGreaterThan(20);
            expect(after.board.top, `${label}: panel rises`).toBeLessThan(idle.board.top - 20);
            expect(after.board.bottom, `${label}: panel bottom anchored`).toBeCloseTo(idle.board.bottom, 0);
            expect(
                after.board.top - after.arena.bottom,
                `${label}: keeps air below the arena`
            ).toBeGreaterThanOrEqual(2);
            expect(after.arena.top, `${label}: arena top`).toBeCloseTo(idle.arena.top, 0);
            expect(after.arena.width, `${label}: arena width`).toBeCloseTo(idle.arena.width, 0);
            expect(after.arena.height, `${label}: arena height`).toBeCloseTo(idle.arena.height, 0);
            expect(after.controls.top, `${label}: controls stay put`).toBeCloseTo(idle.controls.top, 0);
            expect(after.indicators.top, `${label}: chips stay put`).toBeCloseTo(idle.indicators.top, 0);
            expect(after.overflowX, `${label}: no horizontal scroll`).toBeLessThanOrEqual(0);
        }
    });

    test('narrow windows without vertical room keep the compact row', async ({ page }) => {
        for (const viewport of [
            { width: 500, height: 780 },
            { width: 530, height: 790 },
            { width: 600, height: 800 },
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
            expect(after.board.height, `${label}: compact row keeps height`).toBeCloseTo(idle.board.height, 0);
            expect(after.arena.top, `${label}: arena top`).toBeCloseTo(idle.arena.top, 0);
            expect(after.arena.width, `${label}: arena width`).toBeCloseTo(idle.arena.width, 0);
            expect(after.arena.height, `${label}: arena height`).toBeCloseTo(idle.arena.height, 0);
            expect(after.board.top, `${label}: no overlap`).toBeGreaterThanOrEqual(after.arena.bottom - 0.5);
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
        }
    });
});
