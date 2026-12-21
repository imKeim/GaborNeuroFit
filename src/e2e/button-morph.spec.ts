import { test, expect, type Page } from '@playwright/test';

/**
 * Button content morph: the outgoing text/emoji slides left and fades while the
 * incoming content enters from the right, in the same 280 ms curve as the brand
 * wordmark. The accessible label stays the final text only; reduced motion swaps
 * immediately.
 */

const EPOCH = 1760000000000;

async function boot(page: Page, lang: 'ru' | 'en' = 'ru'): Promise<void> {
    await page.addInitScript(
        ({ locale, epoch }) => {
            localStorage.setItem('gabor_lang', locale);
            localStorage.setItem('gabor_db_profiles', JSON.stringify([{ id: 'usr_morph', name: 'Тестовый пациент', createdAt: epoch }]));
            localStorage.setItem('gabor_db_active_uid', 'usr_morph');
            localStorage.setItem('gabor_db_sessions', JSON.stringify([{
                id: 'g_morph', userId: 'usr_morph', timestamp: epoch, protocol: 'occlusion', score: 7, total: 10,
                level: 2, contrast: 55, speed: 'adaptive', isAnaglyph: false, balance: 30, lazyEyeSide: 'left',
            }]));
            localStorage.setItem('gnf.settings.v2', JSON.stringify({
                version: 2,
                system: { mode: 'gabor', lang: locale, muted: false, monoAudio: false },
                gabor: { timerLimitMinutes: 0 },
            }));
        },
        { locale: lang, epoch: EPOCH },
    );
    await page.goto('/');
}

/** Samples a button every animation frame so a mid-morph state cannot be missed. */
async function sampleButton(page: Page, selector: string, frames = 36): Promise<void> {
    await page.evaluate(
        ({ query, count }) => {
            const root = document.querySelector(query) as HTMLElement;
            const store = ((window as unknown as { __morphSamples?: Record<string, Array<Record<string, unknown>>> }).__morphSamples ??= {});
            const samples: Array<Record<string, unknown>> = (store[query] = []);
            const read = (): void => {
                const text = root.querySelector('.morph-text__label') as HTMLElement | null;
                const pseudo = text ? getComputedStyle(text, '::before') : null;
                const emoji = root.querySelector('.morph-emoji') as HTMLElement | null;
                const iconLayers = Array.from(root.querySelectorAll('.morph-icon__layer'));
                samples.push({
                    pseudoContent: pseudo?.content ?? '',
                    pseudoOpacity: pseudo ? Number(pseudo.opacity) : null,
                    textOpacity: text ? Number(getComputedStyle(text).opacity) : null,
                    textTransform: text ? getComputedStyle(text).transform : '',
                    animating: Boolean(text?.classList.contains('morph-text__label--animating')),
                    emojiGhost: emoji ? emoji.querySelectorAll('.morph-emoji__ghost').length : 0,
                    emojiImages: emoji ? Array.from(emoji.querySelectorAll('img.emoji')).map((img) => img.getAttribute('src') ?? '') : [],
                    emojiAnimations: emoji
                        ? emoji.getAnimations({ subtree: true }).map((animation) => (animation as CSSAnimation).animationName)
                        : [],
                    iconOpacities: iconLayers.map((layer) => Number(getComputedStyle(layer).opacity)),
                });
            };
            let left = count;
            const tick = (): void => {
                read();
                if (--left > 0) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        },
        { query: selector, count: frames },
    );
}

async function readSamples(page: Page, selector: string): Promise<Array<Record<string, unknown>>> {
    return page.evaluate(
        (query) =>
            (window as unknown as { __morphSamples: Record<string, Array<Record<string, unknown>>> }).__morphSamples[query],
        selector,
    );
}

test.describe('button content morph', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'animation frames are checked on Chromium');

    test('CSV export morphs its emoji, check and label into the saved state', async ({ page }) => {
        await boot(page);
        await page.click('#btn-stats');
        await expect(page.locator('#stats-modal')).toHaveClass(/modal-open/);
        const label = page.locator('#btn-export-csv .icon-btn__label');
        await expect(label).toHaveClass(/morph-text--ready/);

        await sampleButton(page, '#btn-export-csv');
        const downloadPromise = page.waitForEvent('download');
        await page.click('#btn-export-csv');
        await downloadPromise;

        const status = page.locator('#btn-export-csv [role="status"]');
        await expect(status).toHaveAttribute('aria-live', 'polite');
        expect(await status.innerText()).toBe('Файл сохранён');
        await page.waitForTimeout(380);

        const samples = await readSamples(page, '#btn-export-csv');
        expect(
            samples.some(
                (sample) =>
                    String(sample.pseudoContent).includes('Экспорт CSV') &&
                    Number(sample.pseudoOpacity) > 0.02 &&
                    Number(sample.pseudoOpacity) < 0.98
            ),
            'the old export label fades out mid-flight',
        ).toBe(true);
        expect(
            samples.some((sample) => sample.animating && Number(sample.textOpacity) < 0.98),
            'the incoming label fades in mid-flight',
        ).toBe(true);
        expect(
            samples.some(
                (sample) =>
                    Array.isArray(sample.iconOpacities) &&
                    sample.iconOpacities.length === 2 &&
                    sample.iconOpacities.every((opacity: number) => opacity > 0.02 && opacity < 0.98)
            ),
            'the emoji and check cross-fade in the icon slot',
        ).toBe(true);

        const settled = await page.locator('#btn-export-csv').evaluate((button) => {
            const layers = Array.from(button.querySelectorAll('.morph-icon__layer'));
            const labelEl = button.querySelector('.icon-btn__label') as HTMLElement;
            return {
                text: labelEl.textContent?.trim() ?? '',
                iconTag: button.querySelector('.icon-btn__icon svg')?.tagName.toLowerCase() ?? null,
                layerOpacities: layers.map((layer) => Number(getComputedStyle(layer).opacity)),
                pseudoOpacity: Number(getComputedStyle(button.querySelector('.morph-text__label') as HTMLElement, '::before').opacity),
            };
        });
        expect(settled.text).toBe('Файл сохранён');
        expect(settled.iconTag).toBe('svg');
        expect(settled.layerOpacities[0]).toBeLessThan(0.01);
        expect(settled.layerOpacities[1]).toBe(1);
        expect(settled.pseudoOpacity).toBeLessThan(0.01);
    });

    test('top-bar emoji and the start label morph on press', async ({ page }) => {
        await boot(page);
        await expect(page.locator('#btn-start .morph-text--ready')).toHaveCount(1);

        await sampleButton(page, '#btn-mute');
        await page.click('#btn-mute');
        await page.waitForTimeout(80);
        await sampleButton(page, '#btn-start');
        await page.locator('#btn-start').click({ force: true });
        await page.waitForTimeout(380);

        const muteSamples = await readSamples(page, '#btn-mute');
        expect(
            muteSamples.some(
                (sample) =>
                    Number(sample.emojiGhost) > 0 &&
                    Array.isArray(sample.emojiImages) &&
                    sample.emojiImages.some((src: string) => src.endsWith('/1f50a.svg')) &&
                    sample.emojiImages.some((src: string) => src.endsWith('/1f507.svg'))
            ),
            'mute swaps both Twemoji layers during the morph',
        ).toBe(true);
        expect(
            muteSamples.some(
                (sample) =>
                    Array.isArray(sample.emojiAnimations) &&
                    sample.emojiAnimations.includes('morph-content-in') &&
                    sample.emojiAnimations.includes('morph-content-out')
            ),
            'mute runs the shared in/out morph animation',
        ).toBe(true);
        const muteFinal = await page.locator('#btn-mute').evaluate((button) => ({
            ghost: button.querySelectorAll('.morph-emoji__ghost').length,
            img: button.querySelector('img.emoji')?.getAttribute('src') ?? '',
        }));
        expect(muteFinal.ghost).toBe(0);
        expect(muteFinal.img).toMatch(/\/emojis\/1f507\.svg$/);

        const startSamples = await readSamples(page, '#btn-start');
        expect(
            startSamples.some(
                (sample) =>
                    String(sample.pseudoContent).includes('Старт вспышки') &&
                    Number(sample.pseudoOpacity) > 0.02 &&
                    Number(sample.pseudoOpacity) < 0.98
            ),
            'the old start label rides the pseudo-element',
        ).toBe(true);
        expect(
            startSamples.some((sample) => sample.animating && sample.textTransform !== 'none'),
            'the new start label slides in',
        ).toBe(true);
        await expect(page.locator('#btn-start')).toHaveText(/Повторить вспышку|Идёт вспышка/);
    });

    test('reduced motion swaps button content without intermediate opacity or ghost layers', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await boot(page);
        await page.click('#btn-mute');
        const mute = await page.locator('#btn-mute').evaluate((button) => ({
            ghost: button.querySelectorAll('.morph-emoji__ghost').length,
            images: button.querySelectorAll('img.emoji').length,
            src: button.querySelector('img.emoji')?.getAttribute('src') ?? '',
            animations: button
                .getAnimations({ subtree: true })
                .map((animation) => (animation as CSSAnimation).animationName ?? '')
                .filter((name) => name.startsWith('morph-')),
        }));
        expect(mute.ghost).toBe(0);
        expect(mute.images).toBe(1);
        expect(mute.src).toMatch(/\/emojis\/1f507\.svg$/);
        expect(mute.animations).toEqual([]);

        await page.locator('#btn-start').click({ force: true });
        const start = await page.locator('#btn-start').evaluate((button) => {
            const label = button.querySelector('.morph-text__label') as HTMLElement;
            return {
                animating: label.classList.contains('morph-text__label--animating'),
                animations: button.getAnimations({ subtree: true })
                    .map((animation) => (animation as CSSAnimation).animationName)
                    .filter((name) => name.startsWith('morph-')),
                text: button.textContent?.trim() ?? '',
            };
        });
        expect(start.animating).toBe(false);
        expect(start.animations).toEqual([]);
        expect(start.text).toMatch(/Идёт вспышка|Повторить вспышку|Старт/);
    });
});
