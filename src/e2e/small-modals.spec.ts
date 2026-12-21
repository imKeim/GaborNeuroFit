import { test, expect, type Page } from '@playwright/test';

/**
 * Small alert/confirm dialogs: their title is a centred icon rail plus text.
 * The Fluent tomato has its own optical correction, and the longest English
 * title still fits one line at the intended 16 px compact size.
 */

interface TitleGeometry {
    fontSize: string;
    display: string;
    lines: number;
    titleHeight: number;
    iconCenter: number;
    textCenter: number;
    imgSrc: string;
    imgAlt: string;
    text: string;
}

async function readTitle(page: Page, selector: string): Promise<TitleGeometry> {
    return page.locator(selector).evaluate((title) => {
        const icon = title.querySelector('.modal-title__icon') as HTMLElement | null;
        const img = icon?.querySelector('img.emoji') as HTMLImageElement | null;
        const text = title.querySelector('.modal-title__text') as HTMLElement | null;
        const iconRect = icon?.getBoundingClientRect();
        const range = document.createRange();
        if (text) range.selectNodeContents(text);
        const rects = Array.from(range.getClientRects());
        const textTop = rects.length ? Math.min(...rects.map((rect) => rect.top)) : 0;
        const textBottom = rects.length ? Math.max(...rects.map((rect) => rect.bottom)) : 0;
        return {
            fontSize: getComputedStyle(title).fontSize,
            display: getComputedStyle(title).display,
            lines: rects.length,
            titleHeight: title.getBoundingClientRect().height,
            iconCenter: iconRect ? iconRect.top + iconRect.height / 2 : 0,
            textCenter: (textTop + textBottom) / 2,
            imgSrc: img?.getAttribute('src') ?? '',
            imgAlt: img?.alt ?? '',
            text: text?.textContent?.trim() ?? '',
        };
    });
}

async function openPomodoro(page: Page, lang: 'ru' | 'en'): Promise<void> {
    await page.clock.install();
    await page.addInitScript(
        (locale) => {
            localStorage.setItem(
                'gnf.settings.v2',
                JSON.stringify({ version: 2, system: { lang: locale }, gabor: { timerLimitMinutes: 1 } }),
            );
        },
        lang,
    );
    await page.goto('/');
    await page.click('#btn-timer-toggle');
    await page.clock.fastForward(61_000);
    await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
}

test.describe('small modal title rail', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'geometry is verified on Chromium');

    for (const lang of ['ru', 'en'] as const) {
        test(`Pomodoro title keeps its icon centred on one line (${lang})`, async ({ page }) => {
            await openPomodoro(page, lang);
            const geometry = await readTitle(page, '#custom-alert-title');

            expect(geometry.fontSize).toBe('16px');
            expect(geometry.display).toBe('flex');
            expect(geometry.lines, 'title fits one line').toBe(1);
            expect(geometry.titleHeight).toBeLessThanOrEqual(21);
            expect(geometry.imgSrc).toMatch(/\/ui\/fluent-tomato-color\.svg$/);
            expect(geometry.imgAlt).toBe('🍅');
            expect(geometry.text).toBe(lang === 'ru' ? 'Сессия завершена!' : 'Pomodoro Session Complete!');
            expect(Math.abs(geometry.iconCenter - geometry.textCenter)).toBeLessThanOrEqual(1);
        });
    }

    test('alert and confirm icons swap when a dialog replaces the title', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({ version: 2, system: { lang: 'ru' } }));
        });
        await page.goto('/');
        await page.click('#btn-stats');
        await expect(page.locator('#stats-modal')).toHaveClass(/modal-open/);

        await page.click('#btn-add-profile');
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('#custom-alert-title .modal-title__text')).toHaveText('Предупреждение');
        await expect(page.locator('#custom-alert-title .modal-title__icon img.emoji')).toHaveAttribute(
            'src',
            /\/emojis\/26a0\.svg$/,
        );
        await page.click('#btn-close-custom-alert');
        await page.waitForTimeout(350);

        await page.click('#btn-clear-history');
        await expect(page.locator('#custom-confirm-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('#custom-confirm-title .modal-title__text')).toHaveText('Опасно');
        await expect(page.locator('#custom-confirm-title .modal-title__icon img.emoji')).toHaveAttribute(
            'src',
            /\/emojis\/274c\.svg$/,
        );
        await page.click('#btn-confirm-no');
        await page.waitForTimeout(350);

        await page.click('#btn-add-profile');
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('#custom-alert-title .modal-title__icon img.emoji')).toHaveAttribute(
            'src',
            /\/emojis\/26a0\.svg$/,
        );
    });

    test('confirm title uses the same centred icon rail', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem('gnf.settings.v2', JSON.stringify({ version: 2, system: { lang: 'ru' } }));
        });
        await page.goto('/');
        await page.click('#btn-stats');
        await expect(page.locator('#stats-modal')).toHaveClass(/modal-open/);
        await page.click('#btn-clear-history');
        await expect(page.locator('#custom-confirm-modal')).toHaveClass(/modal-open/);

        const geometry = await readTitle(page, '#custom-confirm-title');
        expect(geometry.fontSize).toBe('16px');
        expect(geometry.lines).toBe(1);
        expect(geometry.imgSrc).toMatch(/\/emojis\/274c\.svg$/);
        expect(geometry.text).toBe('Опасно');
        expect(Math.abs(geometry.iconCenter - geometry.textCenter)).toBeLessThanOrEqual(1);
    });
});
