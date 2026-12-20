/**
 * @file accessibility.spec.ts
 * @description The clinical shell has to stay operable for a low-vision therapist, a
 * screen-reader user and a deaf patient. axe checks names, roles, states, landmarks
 * and relationships in the states a user actually meets.
 *
 * One rule is held back on purpose, recorded in
 * `docs/research/2026-12-14-accessibility-audit.md`:
 * - `meta-viewport` is the deliberate clinical lock of `index.html`.
 */

import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
/**
 * `meta-viewport` is the deliberate clinical lock of `index.html`: pinch-zoom would
 * change the angular size of the Gabor patch and destroy the calibrated spatial
 * frequency. Desktop zoom is unaffected; an in-app interface scale is the agreed
 * low-vision route, tracked in the audit document.
 */
const PENDING_RULES = ['meta-viewport'];

async function violations(page: Page): Promise<string[]> {
    const { violations: found } = await new AxeBuilder({ page })
        .withTags(WCAG_TAGS)
        .disableRules(PENDING_RULES)
        .analyze();

    return found.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
}

async function expectClean(page: Page): Promise<void> {
    // Hovering or starting a trial flips the status bar into hint mode, which fades the
    // mode line out over 0.2 s; axe must measure contrast on the settled frame, not a
    // half-transparent mid-fade sample.
    await page.evaluate(async () => {
        const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        // Let Vue flush the click/space handler into class changes before sampling.
        await frame();
        await frame();
        while (true) {
            const content = document.querySelector('#mode-status-bar .status-content');
            if (!content) return;
            const opacity = Number(getComputedStyle(content).opacity);
            if (opacity === 0 || opacity === 1) return;
            await frame();
        }
    });
    expect(await violations(page)).toEqual([]);
}

test.describe('accessibility: the shell is operable without sight or hearing', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'axe runs on Chromium');

    test('idle arena', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('#btn-start')).toBeVisible();
        await expectClean(page);
    });

    test('settings sheet', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-settings');
        const modal = page.locator('#settings-modal');
        await expect(modal).toBeVisible();
        // Contrast is checked on the settled sheet, not while its fade lowers opacity.
        await expect(modal).toHaveCSS('opacity', '1');
        await expectClean(page);
    });

    test('dashboard sheet', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-stats');
        const modal = page.locator('#stats-modal');
        await expect(modal).toBeVisible();
        await expect(modal).toHaveCSS('opacity', '1');
        await expectClean(page);
    });

    test('handbook sheet', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-info');
        const modal = page.locator('#info-modal');
        await expect(modal).toBeVisible();
        await expect(modal).toHaveCSS('opacity', '1');
        await expectClean(page);
    });

    test('author card', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-brand');
        await expect(page.locator('#brand-about')).toBeVisible();
        await expectClean(page);
    });

    test('synoptophore alignment', async ({ page }) => {
        await page.goto('/?mode=synoptophore');
        // The primary button pulses while the block is fresh, so it never becomes
        // "stable" for a pointer click. Space is the keyboard path a screen-reader
        // user takes anyway, and it exercises the same HUD action.
        await page.keyboard.press('Space');
        await expect(page.locator('#container')).toHaveAttribute('data-synop-state', 'align');
        await expectClean(page);
    });

    test('paused session', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-pause');
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'true');
        // Let the watermark finish its fade before evaluating its contrast.
        await expect(page.locator('#pause-watermark')).toHaveCSS('opacity', '1');
        await expectClean(page);
    });

    test('keeps the focus ring of the top dashboard control inside the scroll body', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/');
        await page.click('#btn-stats');
        const modal = page.locator('#stats-modal');
        await expect(modal).toBeVisible();
        await expect(modal).toHaveCSS('opacity', '1');

        let focused = false;
        for (let press = 0; press < 80; press++) {
            await page.keyboard.press('Tab');
            focused = await page.evaluate(() => document.activeElement?.id === 'select-active-profile');
            if (focused) break;
        }
        expect(focused, 'the profile select must be reachable with Tab').toBe(true);
        // The select transitions its border and ring for 200 ms.
        await page.waitForTimeout(250);

        const geometry = await page.evaluate(() => {
            const body = document.querySelector('#stats-modal .modal-scroll-body') as HTMLElement;
            const select = document.getElementById('select-active-profile') as HTMLElement;
            const bodyBox = body.getBoundingClientRect();
            const selectBox = select.getBoundingClientRect();
            const style = getComputedStyle(select);
            return {
                clipGap: selectBox.top - bodyBox.top,
                focusVisible: select.matches(':focus-visible'),
                boxShadow: style.boxShadow,
            };
        });
        expect(geometry.focusVisible).toBe(true);
        expect(geometry.boxShadow).toContain('rgb(102, 170, 255) 0px 0px 0px 3px');
        // The ring hangs 3 px above the control; the scroll clip line must sit above it.
        expect(geometry.clipGap).toBeGreaterThanOrEqual(3);
        expect(await page.evaluate(() => document.documentElement.classList.contains('keyboard-nav'))).toBe(true);
    });

    test('keeps the profile select ring for keyboard navigation only', async ({ page }) => {
        await page.goto('/');
        await page.click('#btn-stats');
        const modal = page.locator('#stats-modal');
        await expect(modal).toBeVisible();
        await expect(modal).toHaveCSS('opacity', '1');

        const select = page.locator('#select-active-profile');
        const box = await select.boundingBox();
        expect(box).not.toBeNull();
        await page.mouse.click(box!.x + box!.width - 12, box!.y + box!.height / 2);
        await expect(select).toBeFocused();
        const mouseState = await select.evaluate((element) => ({
            focusVisible: element.matches(':focus-visible'),
            boxShadow: getComputedStyle(element).boxShadow,
            keyboardClass: document.documentElement.classList.contains('keyboard-nav'),
        }));
        expect(mouseState.focusVisible).toBe(true);
        expect(mouseState.keyboardClass).toBe(false);
        expect(mouseState.boxShadow).toBe('none');

        // A keyboard Tab clears the pointer modality and raises the ring again.
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        let reached = false;
        for (let press = 0; press < 80; press++) {
            await page.keyboard.press('Tab');
            if (await page.evaluate(() => document.activeElement?.id === 'select-active-profile')) {
                reached = true;
                break;
            }
        }
        expect(reached, 'the profile select must be reachable with Tab').toBe(true);
        await page.waitForTimeout(250);
        const keyboardState = await select.evaluate((element) => ({
            keyboardClass: document.documentElement.classList.contains('keyboard-nav'),
            boxShadow: getComputedStyle(element).boxShadow,
        }));
        expect(keyboardState.keyboardClass).toBe(true);
        expect(keyboardState.boxShadow).toContain('rgb(102, 170, 255) 0px 0px 0px 3px');
    });

    test('shows a visible keyboard ring on the pulsing start trigger', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('#btn-start')).toHaveClass(/start-pulse/);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        let reached = false;
        for (let press = 0; press < 30; press++) {
            await page.keyboard.press('Tab');
            if (await page.evaluate(() => document.activeElement?.id === 'btn-start')) {
                reached = true;
                break;
            }
        }
        expect(reached, 'the pulsing start trigger must be reachable with Tab').toBe(true);
        await page.waitForTimeout(260);
        const state = await page.locator('#btn-start').evaluate((element) => {
            const style = getComputedStyle(element);
            return {
                focusVisible: element.matches(':focus-visible'),
                animation: style.animationName,
                outlineStyle: style.outlineStyle,
                outlineWidth: style.outlineWidth,
                outlineColor: style.outlineColor,
                boxShadow: style.boxShadow,
            };
        });
        expect(state.focusVisible).toBe(true);
        expect(state.animation).toBe('startBluePulse');
        expect(state.outlineStyle).toBe('solid');
        expect(state.outlineWidth).toBe('3px');
        expect(state.outlineColor).toBe('rgb(102, 170, 255)');
        // The pulse owns box-shadow; the focus ring must not stack a second shadow there.
        expect(state.boxShadow).not.toContain('rgb(102, 170, 255)');
    });

    test('lights the arena halo for keyboard focus without stacking an outline', async ({ page }) => {
        await page.goto('/');
        const container = page.locator('#container');
        const workspace = page.locator('#workspace');
        await expect(container).toHaveAttribute('tabindex', '0');
        await expect(container).toHaveAttribute('role', 'region');
        await expect(container).toHaveAttribute('aria-label', 'Visual stimulation field');
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        let reached = false;
        for (let press = 0; press < 30; press++) {
            await page.keyboard.press('Tab');
            if (await page.evaluate(() => document.activeElement?.id === 'container')) {
                reached = true;
                break;
            }
        }
        expect(reached, 'the arena field must be reachable with Tab').toBe(true);
        await expect(workspace).toHaveClass(/field-focus/);
        await page.waitForTimeout(140);
        const focused = await container.evaluate((element) => {
            const workspaceEl = document.getElementById('workspace')!;
            const halo = getComputedStyle(workspaceEl, '::before');
            return {
                focusVisible: element.matches(':focus-visible'),
                outlineStyle: getComputedStyle(element).outlineStyle,
                haloOpacity: halo.opacity,
            };
        });
        expect(focused.focusVisible).toBe(true);
        expect(focused.outlineStyle).toBe('none');
        expect(focused.haloOpacity).toBe('0.78');

        // Leaving the field retires the halo.
        await page.keyboard.press('Tab');
        await expect(workspace).not.toHaveClass(/field-focus/);
        await page.waitForTimeout(280);
        expect(await workspace.evaluate((element) => getComputedStyle(element, '::before').opacity)).toBe('0');

        // A pointer click focuses the field for hotkeys but must not raise the halo.
        await page.goto('/?mode=synoptophore');
        await page.locator('#btn-start').click({ force: true });
        await expect(container).toHaveAttribute('data-synop-state', 'align');
        const arenaBox = await container.boundingBox();
        await page.mouse.click(arenaBox!.x + arenaBox!.width / 2, arenaBox!.y + arenaBox!.height / 2);
        await expect(container).toBeFocused();
        await expect(workspace).not.toHaveClass(/field-focus/);
        expect(await container.evaluate((element) => element.matches(':focus-visible'))).toBe(false);
        await page.waitForTimeout(280);
        expect(await workspace.evaluate((element) => getComputedStyle(element, '::before').opacity)).toBe('0');
    });

    test('announces the answer outcome in a visually hidden live region', async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(() => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({ version: 2, gabor: { static: true, autoAdvance: false } })
            );
        });
        await page.goto('/');
        await page.clock.runFor(600);

        const announcer = page.locator('#outcome-announcer');
        await expect(announcer).toHaveAttribute('role', 'status');
        await expect(announcer).toHaveAttribute('aria-live', 'polite');
        await expect(announcer).toHaveAttribute('aria-atomic', 'true');
        await expect(announcer).toHaveText('');
        const hidden = await announcer.evaluate((element) => {
            const style = getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            return style.position === 'absolute' && rect.width <= 1 && rect.height <= 1;
        });
        expect(hidden, 'the announcer must stay visually hidden').toBe(true);

        await page.locator('#btn-start').click({ force: true });
        await page.clock.runFor(260);
        await page.click('#btn-left');

        const overlay = page.locator('#flash-overlay');
        await expect(overlay).toHaveClass(/flash-(success|error)/);
        const flashClass = await overlay.getAttribute('class');
        const correct = flashClass?.includes('flash-success') === true;
        const expected = correct ? 'Correct answer' : 'Wrong answer';
        await expect(announcer).toHaveText(expected);

        const visibleOutcome = page.locator('#outcome-state');
        await expect(visibleOutcome).toBeVisible();
        await expect(visibleOutcome).toContainText(expected);
        await expect(visibleOutcome).toHaveAttribute('aria-hidden', 'true');

        await page.clock.runFor(30);
        await expect(visibleOutcome.locator(`.outcome-state__layer--${correct ? 'success' : 'error'}`)).toHaveClass(/is-active/);
        const outcomeLayout = await page.evaluate(() => {
            const chip = document.getElementById('outcome-state')!;
            const badge = document.querySelector('#indicators .badge')!;
            const slot = chip.closest('.outcome-slot')!;
            const layer = chip.querySelector('.outcome-state__layer.is-active')!;
            const icon = layer.querySelector('.outcome-state__icon')!;
            const path = icon.querySelector('path')!;
            const slotRect = slot.getBoundingClientRect();
            const badgeRect = badge.getBoundingClientRect();
            const pathStyle = getComputedStyle(path);
            const iconRect = icon.getBoundingClientRect();
            const chipRect = chip.getBoundingClientRect();
            const labelFontSize = getComputedStyle(layer.querySelector('.outcome-state__label')!).fontSize;
            const badgeFontSize = getComputedStyle(badge).fontSize;
            const layerAnchors = [...chip.querySelectorAll('.outcome-state__layer')].map((item) => {
                const itemIcon = item.querySelector('.outcome-state__icon')!.getBoundingClientRect();
                const itemLabel = item.querySelector('.outcome-state__label')!.getBoundingClientRect();
                return {
                    leftGap: itemIcon.left - chipRect.left,
                    rightGap: chipRect.right - itemLabel.right,
                };
            });
            return {
                layerAnchors,
                labelFontSize,
                badgeFontSize,
                beforeBadge: Boolean(chip.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING),
                sameRowAsBadges: Math.abs(slotRect.top - badgeRect.top) < 1 && slotRect.left <= badgeRect.left,
                inBadgeRow: chip.closest('#score-chips') !== null && chip.closest('#score-text') === null,
                iconTag: icon.tagName.toLowerCase(),
                iconFill: pathStyle.fill,
                iconColor: getComputedStyle(layer).color,
                iconBox: iconRect.width,
                iconHeight: iconRect.height,
                slotWidth: getComputedStyle(slot).width,
                slotVisible: slot.classList.contains('outcome-slot--visible'),
                slotAnimates: getComputedStyle(slot).transitionProperty.includes('width'),
            };
        });
        expect(outcomeLayout.beforeBadge).toBe(true);
        expect(outcomeLayout.sameRowAsBadges).toBe(true);
        expect(outcomeLayout.inBadgeRow).toBe(true);
        expect(outcomeLayout.iconTag).toBe('svg');
        expect(outcomeLayout.iconFill).toBe(outcomeLayout.iconColor);
        expect(outcomeLayout.iconColor).toBe(correct ? 'rgb(34, 197, 94)' : 'rgb(248, 113, 113)');
        expect(outcomeLayout.slotVisible).toBe(true);
        expect(outcomeLayout.slotAnimates).toBe(true);
        expect(outcomeLayout.iconBox).toBe(16);
        expect(outcomeLayout.iconHeight).toBe(16);
        // The outcome word uses the same type size as the stage and contrast chips.
        expect(outcomeLayout.labelFontSize).toBe(outcomeLayout.badgeFontSize);
        // The icon + word group is centred inside the fixed-width outcome pill in both
        // the correct and wrong layers: equal air to the left of the icon and to the
        // right of the label.
        expect(outcomeLayout.layerAnchors).toHaveLength(2);
        for (const anchor of outcomeLayout.layerAnchors) {
            expect(Math.abs(anchor.leftGap - anchor.rightGap)).toBeLessThan(0.6);
        }

        await page.clock.runFor(370);
        await expect(announcer).toHaveText('');
        // The visible word stays until the next answer or block reset.
        await expect(visibleOutcome).toBeVisible();
        await expect(visibleOutcome).toContainText(expected);
    });

    test('gives the outcome pill even air for check and cross in RU and EN', async ({ page }) => {
        for (const viewport of [
            { width: 1280, height: 900, chipHeight: 26, iconSize: 16, pad: 11, gap: 6, minAir: 11.9 },
            { width: 390, height: 844, chipHeight: 22.8, iconSize: 13.6, pad: 9.4, gap: 4.4, minAir: 8 },
        ]) {
            await page.setViewportSize(viewport);
            for (const locale of ['ru', 'en'] as const) {
                await page.goto('/');
                await page.evaluate(
                    (lang) =>
                        localStorage.setItem(
                            'gnf.settings.v2',
                            JSON.stringify({ version: 2, system: { lang } })
                        ),
                    locale
                );
                await page.reload();
                await expect(page.locator('html')).toHaveAttribute('lang', locale);

                const chips = await page.evaluate(() =>
                    Array.from(document.querySelectorAll('.outcome-measure .outcome-state')).map((chip) => {
                        const layer = chip.querySelector('.outcome-state__layer')!;
                        const icon = layer.querySelector('.outcome-state__icon')!;
                        const label = layer.querySelector('.outcome-state__label')!;
                        const chipRect = chip.getBoundingClientRect();
                        const iconRect = icon.getBoundingClientRect();
                        const labelRect = label.getBoundingClientRect();
                        const layerStyle = getComputedStyle(layer);
                        const pathBox = icon.querySelector('path')!.getBBox();
                        const scale = iconRect.width / 36;
                        return {
                            text: label.textContent ?? '',
                            width: chipRect.width,
                            height: chipRect.height,
                            iconBox: iconRect.width,
                            padLeft: parseFloat(layerStyle.paddingLeft),
                            padRight: parseFloat(layerStyle.paddingRight),
                            gap: parseFloat(layerStyle.gap),
                            leftInkAir: iconRect.left + pathBox.x * scale - chipRect.left,
                            rightAir: chipRect.right - labelRect.right,
                        };
                    })
                );

                expect(chips.map((chip) => chip.text)).toEqual(
                    locale === 'ru' ? ['Ответ верный', 'Ответ неверный'] : ['Correct answer', 'Wrong answer']
                );
                for (const chip of chips) {
                    expect(chip.height).toBeCloseTo(viewport.chipHeight, 1);
                    expect(chip.iconBox).toBeCloseTo(viewport.iconSize, 1);
                    expect(chip.padLeft).toBeCloseTo(viewport.pad, 1);
                    expect(chip.padRight).toBeCloseTo(viewport.pad, 1);
                    expect(chip.gap).toBeCloseTo(viewport.gap, 1);
                    expect(chip.leftInkAir).toBeGreaterThanOrEqual(viewport.minAir);
                    expect(chip.rightAir).toBeGreaterThanOrEqual(viewport.minAir);
                    expect(Math.abs(chip.leftInkAir - chip.rightAir)).toBeLessThan(1);
                    expect(chip.width).toBeLessThan(160);
                }
            }
        }
    });

    test('shows the visual preparation frame for Gabor and RDS only', async ({ page }) => {
        await page.clock.install();
        await page.goto('/');
        await page.clock.runFor(600);
        const workspace = page.locator('#workspace');
        const container = page.locator('#container');
        await expect(container).not.toHaveClass(/cueing/);
        await expect(workspace).not.toHaveClass(/halo-active/);

        await page.locator('#btn-start').click({ force: true });
        await expect(container).toHaveClass(/cueing/);
        await expect(workspace).toHaveClass(/halo-active/);
        const cue = await workspace.evaluate((element) => {
            const pseudo = getComputedStyle(element, '::before');
            const box = getComputedStyle(document.getElementById('container')!);
            return {
                backgroundImage: pseudo.backgroundImage,
                animationName: pseudo.animationName,
                outlineStyle: box.outlineStyle,
            };
        });
        expect(cue.backgroundImage).toContain('conic-gradient');
        expect(cue.animationName).toBe('arenaHaloTurn');
        expect(cue.outlineStyle).toBe('none');
        await page.clock.runFor(180);
        await expect(container).not.toHaveClass(/cueing/);
        await expect(workspace).not.toHaveClass(/halo-active/);

        await page.goto('/?mode=rds');
        await page.clock.runFor(600);
        await page.locator('#btn-start').click({ force: true });
        await expect(page.locator('#container')).toHaveClass(/cueing/);
        await expect(workspace).toHaveClass(/halo-active/);
        await page.clock.runFor(180);
        await expect(page.locator('#container')).not.toHaveClass(/cueing/);

        await page.goto('/?mode=synoptophore');
        await page.clock.runFor(600);
        await page.keyboard.press('Space');
        await expect(page.locator('#container')).toHaveAttribute('data-synop-state', 'align');
        await expect(page.locator('#container')).not.toHaveClass(/cueing/);
        await expect(workspace).not.toHaveClass(/halo-active/);
    });

    test.describe('phone portrait', () => {
        test.use({ viewport: { width: 360, height: 640 } });

        test('idle arena', async ({ page }) => {
            await page.goto('/');
            await expect(page.locator('#btn-start')).toBeVisible();
            await expectClean(page);
        });
    });
});
