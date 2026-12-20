import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs/promises';

/**
 * Task 7 acceptance: the legacy patient dashboard reads real sessions, draws
 * the three modality charts and leaderboards, manages profiles, switches tabs
 * and round-trips the CSV report. Selectors are the reference ones.
 */

const EPOCH = 1760000000000;

const profile = { id: 'usr_test', name: 'Тестовый пациент', createdAt: EPOCH };

const hours = (offset: number): number => EPOCH + offset * 3600000;

const gabor = (id: string, offset: number, contrast: number, score = 7) => ({
    id,
    userId: profile.id,
    timestamp: hours(offset),
    protocol: 'occlusion',
    score,
    total: 10,
    level: 2,
    contrast,
    speed: 'adaptive',
    isAnaglyph: false,
    balance: 30,
    lazyEyeSide: 'left',
    isFlickerEnabled: false,
    isCrowdingEnabled: false,
    isPeripheralEnabled: false,
    isPermanentCrossEnabled: false,
    flankerDistanceCoeff: 2,
});

const rds = (id: string, offset: number, disparity: number) => ({
    id,
    userId: profile.id,
    timestamp: hours(offset),
    protocol: 'rds',
    score: 5,
    total: 8,
    level: 3,
    isAnaglyph: true,
    balance: 30,
    lazyEyeSide: 'left',
    rdsDotSize: 4,
    rdsDensity: 0.5,
    rdsDisparity: disparity,
});

const synop = (id: string, offset: number, x: number, y: number, outcome: 'success' | 'slip' = 'slip') => ({
    id,
    userId: profile.id,
    timestamp: hours(offset),
    protocol: 'synoptophore',
    synopTargetX: x,
    synopTargetY: y,
    synopStartDistance: 40,
    synopOutcome: outcome,
    speed: 2500,
    isAnaglyph: true,
    balance: 30,
    lazyEyeSide: 'left',
    synopFlickerActive: false,
});

/** `main:public/i18n/ru.json → csvHeaders`: what the legacy build actually wrote. */
const LEGACY_HEADERS = [
    'Дата',
    'Режим',
    'Ленивый глаз',
    'Счет/Всего',
    'Точность %',
    'Этап Габора',
    'Порог контраста %',
    'Балансир контраста %',
    'Фликкер 10Гц',
    'Дистракторы',
    'Периферийный сдвиг',
    'Постоянный крест',
    'Девиация Synop X (px)',
    'Девиация Synop Y (px)',
    'Начальная дистанция Synop (px)',
    'Результат',
    'Размер точки RDS (px)',
    'Плотность RDS %',
    'Порог диспаратности RDS (px)',
];

const seed = async (page: Page, sessions: unknown[]): Promise<void> => {    await page.addInitScript(
        ({ patient, storedSessions, settings }) => {
            localStorage.setItem('gabor_lang', 'ru');
            localStorage.setItem('gabor_db_profiles', JSON.stringify([patient]));
            localStorage.setItem('gabor_db_active_uid', patient.id);
            localStorage.setItem('gabor_db_sessions', JSON.stringify(storedSessions));
            localStorage.setItem('gnf.settings.v2', JSON.stringify(settings));
        },
        {
            patient: profile,
            storedSessions: sessions,
            settings: {
                version: 2,
                system: { mode: 'gabor', lang: 'ru', muted: true, monoAudio: false },
                gabor: { timerLimitMinutes: 0 },
            },
        }
    );
};

const openDashboard = async (page: Page): Promise<void> => {
    await page.goto('/');
    await page.click('#btn-stats');
    await expect(page.locator('#stats-modal')).toBeVisible();
};

/** Seeds a multi-patient database; the single-profile `seed` above cannot. */
const seedProfiles = async (
    page: Page,
    profiles: { id: string; name: string }[],
    active: string,
    sessions: unknown[] = []
): Promise<void> => {
    await page.addInitScript(
        ({ patients, activeId, storedSessions, settings }) => {
            localStorage.setItem('gabor_lang', 'ru');
            localStorage.setItem('gabor_db_profiles', JSON.stringify(patients));
            localStorage.setItem('gabor_db_active_uid', activeId);
            localStorage.setItem('gabor_db_sessions', JSON.stringify(storedSessions));
            localStorage.setItem('gnf.settings.v2', JSON.stringify(settings));
        },
        {
            patients: profiles.map((patient, index) => ({ ...patient, createdAt: EPOCH + index })),
            activeId: active,
            storedSessions: sessions,
            settings: {
                version: 2,
                system: { mode: 'gabor', lang: 'ru', muted: true, monoAudio: false },
                gabor: { timerLimitMinutes: 0 },
            },
        }
    );
};

/** The persisted sessions, straight from the database the dashboard and CSV read. */
const storedSessions = (page: Page): Promise<Record<string, unknown>[]> =>
    page.evaluate(() => JSON.parse(localStorage.getItem('gabor_db_sessions') ?? '[]'));

/** The reference build pulses the idle trigger, so a plain click never stabilises. */
const clickStart = (page: Page) => page.locator('#btn-start').click({ force: true });

/** Dashboard fixtures boot in Russian; the HUD labels follow the dictionary. */
const REFLASH = /Re-Flash|Повторить вспышку/;
const RUNNING_FLASH = /Flash in Progress|Идёт вспышка/;
const totals = (value: number) => new RegExp(`Total: ${value}|Всего: ${value}\\b`);

type ImportFile = string | { name: string; mimeType: string; buffer: Buffer };

/**
 * A report is parsed, then `main:msgImportConfirm` names the count and the active
 * profile; the sessions land only after Yes.
 */
const importAccepted = async (page: Page, file: ImportFile, count: number, profile = 'Тестовый пациент'): Promise<void> => {
    await page.setInputFiles('#input-import-csv', file);
    await expect(page.locator('#custom-confirm-modal')).toHaveClass(/modal-open/);
    await expect(page.locator('#custom-confirm-title')).toContainText('Импорт тренировок');
    await expect(page.locator('#custom-confirm-text')).toContainText(
        `импортировать ${count} сессий в активный профиль текущего пациента «${profile}»`
    );
    await page.click('#btn-confirm-yes');
    await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
    await expect(page.locator('#custom-alert-text')).toContainText(`Успешно импортировано ${count} сессий`);
    await page.click('#btn-close-custom-alert');
    await expect(page.locator('#custom-alert-modal')).not.toHaveClass(/modal-open/);
};

/** A refused file adds nothing and says why. */
const importRefused = async (page: Page, file: ImportFile): Promise<void> => {
    await page.setInputFiles('#input-import-csv', file);
    await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
    await expect(page.locator('#custom-alert-text')).toHaveText(
        'Не удалось разобрать CSV-файл. Пожалуйста, убедитесь в правильности формата.'
    );
    await page.click('#btn-close-custom-alert');
    await expect(page.locator('#custom-alert-modal')).not.toHaveClass(/modal-open/);
};

test.describe('reactive shell: legacy patient dashboard', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'download and canvas checks run on Chromium');

    test('draws charts and leaderboards and switches the three modality tabs', async ({ page }) => {
        await seed(page, [
            gabor('g1', 1, 55, 6),
            gabor('g2', 2, 45, 8),
            rds('r1', 3, 2),
            rds('r2', 4, 3),
            synop('s1', 5, 6, 8),
            synop('s2', 6, 2, 2, 'success'),
        ]);
        await openDashboard(page);

        await expect(page.locator('#statsTitle')).toHaveText('История и прогресс тренировок');
        await expect(page.locator('body')).toHaveClass(/modal-is-open/);
        await expect(page.locator('#select-active-profile')).toHaveValue(profile.id);
        await expect(page.locator('#select-active-profile option')).toHaveCount(1);

        // Gabor is the default tab: two sessions, newest first.
        await expect(page.locator('#tab-gabor-content')).toBeVisible();
        await expect(page.locator('#tab-tab-synop-content')).toBeHidden();
        await expect(page.locator('#tab-rds-content')).toBeHidden();
        await expect(page.locator('#progress-chart-container svg polyline')).toHaveCount(1);
        await expect(page.locator('#progress-chart-container circle')).toHaveCount(2);
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(2);
        await expect(page.locator('#leaderboard-list .leaderboard-item').first()).toContainText(
            'Счёт: 8/10 | Этап: 2 | Контраст: 45% | Глаз: Л'
        );
        await expect(page.locator('#leaderboard-list .leaderboard-item').first()).toContainText('Повязка');

        // Stereogram tab: its own chart and rows.
        await page.click('#tab-rds');
        await expect(page.locator('#tab-rds-content')).toBeVisible();
        await expect(page.locator('#tab-gabor-content')).toBeHidden();
        await expect(page.locator('#rds-chart-container svg polyline')).toHaveCount(1);
        await expect(page.locator('#leaderboard-list-rds .leaderboard-item')).toHaveCount(2);
        await expect(page.locator('#leaderboard-list-rds')).toContainText(
            'Размер точки: 4px | Плотность шума: 50%'
        );

        // Synoptophore tab: angle in pixels and prism diopters, plus the outcome.
        await page.click('#tab-synop');
        await expect(page.locator('#tab-tab-synop-content')).toBeVisible();
        await expect(page.locator('#tab-rds-content')).toBeHidden();
        await expect(page.locator('#synop-chart-container svg polyline')).toHaveCount(1);
        await expect(page.locator('#leaderboard-list-synop .leaderboard-item')).toHaveCount(2);
        await expect(page.locator('#leaderboard-list-synop')).toContainText(
            'Угол: X: +2px (+0.13Δ) | Y: +2px (+0.13Δ)'
        );
        await expect(page.locator('#leaderboard-list-synop')).toContainText('Идеальное слияние 100%');

        await page.click('#btn-close-stats');
        await expect(page.locator('#stats-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#stats-modal')).toBeHidden();
        await expect(page.locator('body')).not.toHaveClass(/modal-is-open/);
    });

    /**
     * The profile label is stretched across the row by `flex: 1`. With `for=...`
     * that turned all empty space up to the dropdown into a click target and lit
     * the focus ring as if the dropdown itself was pressed. Only the select box
     * (and keyboard focus) may react; the label keeps its look but is no longer
     * tied to the select with `for`, and the select names itself via `aria-label`.
     */
    test('focuses the active-profile select only when the select itself is clicked', async ({ page }) => {
        await openDashboard(page);

        const points = await page.evaluate(() => {
            const label = document.querySelector('#stats-modal .settings-row label') as HTMLElement;
            const select = document.getElementById('select-active-profile') as HTMLElement;
            const range = document.createRange();
            range.selectNodeContents(label);
            const text = range.getBoundingClientRect();
            const box = select.getBoundingClientRect();
            const midY = (box.top + box.bottom) / 2;
            return {
                gap: { x: (text.right + box.left) / 2, y: midY },
                text: { x: (text.left + text.right) / 2, y: (text.top + text.bottom) / 2 },
                select: { x: (box.left + box.right) / 2, y: midY },
            };
        });

        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.mouse.click(points.gap.x, points.gap.y);
        expect(await page.evaluate(() => document.activeElement?.id)).not.toBe('select-active-profile');

        await page.mouse.click(points.text.x, points.text.y);
        expect(await page.evaluate(() => document.activeElement?.id)).not.toBe('select-active-profile');

        await page.mouse.click(points.select.x, points.select.y);
        expect(await page.evaluate(() => document.activeElement?.id)).toBe('select-active-profile');
        const pointerRing = await page.evaluate(() => {
            const select = document.getElementById('select-active-profile') as HTMLElement;
            return {
                focusVisible: select.matches(':focus-visible'),
                boxShadow: getComputedStyle(select).boxShadow,
                keyboardClass: document.documentElement.classList.contains('keyboard-nav'),
            };
        });
        // Chromium marks a select `:focus-visible` even on a pointer click; only the
        // keyboard-modality class may raise the ring, so the mouse click stays quiet.
        expect(pointerRing.focusVisible).toBe(true);
        expect(pointerRing.keyboardClass).toBe(false);
        expect(pointerRing.boxShadow).toBe('none');
        await page.keyboard.press('Escape');
    });

    /**
     * An empty history keeps the card, because the panel marks where the sessions
     * will live. The message inside is the problem: a bright 14px row in an empty
     * frame read as a failed load. It is now set like the chart legend above — 11px,
     * grey, light — and the list itself is hidden until the first session.
     */
    test('keeps the empty history card and quiets its message', async ({ page }) => {
        await seed(page, []);
        await openDashboard(page);

        const tabs = [
            { button: null, panel: '#tab-gabor-content' },
            { button: '#tab-synop', panel: '#tab-tab-synop-content' },
            { button: '#tab-rds', panel: '#tab-rds-content' },
        ] as const;

        for (const { button, panel } of tabs) {
            if (button) await page.click(button);
            const card = page.locator(`${panel} .leaderboard-container`);
            await expect(card.locator('.chart-legend-wrapper')).toHaveText('История пуста');
            await expect(card.locator('.leaderboard-list')).toBeHidden();
            expect(await card.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
            expect(
                await card.locator('.chart-legend-wrapper span').evaluate((el) => {
                    const style = getComputedStyle(el);
                    return { size: style.fontSize, color: style.color, weight: style.fontWeight };
                })
            ).toEqual({ size: '11px', color: 'rgb(161, 161, 170)', weight: '300' });
        }

        await seed(page, [gabor('g1', 1, 55)]);
        await page.reload();
        await openDashboard(page);

        const filled = page.locator('#tab-gabor-content .leaderboard-container');
        await expect(filled.locator('.leaderboard-list')).toBeVisible();
        await expect(filled.locator('.leaderboard-item')).toHaveCount(1);
        await expect(filled.locator('.chart-legend-wrapper')).toHaveCount(0);
    });

    test('adds, selects and deletes patient profiles', async ({ page }) => {
        await seed(page, [gabor('g1', 1, 55), gabor('g2', 2, 45)]);
        await openDashboard(page);

        await page.fill('#input-new-profile', 'Второй пациент');
        await page.click('#btn-add-profile');

        await expect(page.locator('#select-active-profile option')).toHaveCount(2);
        await expect(page.locator('#select-active-profile option:checked')).toHaveText('Второй пациент');
        await expect(page.locator('#input-new-profile')).toHaveValue('');
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(1);
        await expect(page.locator('#leaderboard-list')).toContainText('История пуста');

        await page.selectOption('#select-active-profile', profile.id);
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(2);

        // Delete the added profile: the original one stays active.
        const addedId = await page.locator('#select-active-profile option').nth(1).getAttribute('value');
        await page.selectOption('#select-active-profile', addedId as string);

        // The destructive action asks first; the old two-click button is gone.
        await page.click('#btn-delete-profile');
        await expect(page.locator('#custom-confirm-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('#custom-confirm-title')).toContainText('Опасно');
        await expect(page.locator('#custom-confirm-text')).toContainText('Второй пациент');
        await page.click('#btn-confirm-yes');

        await expect(page.locator('#select-active-profile option')).toHaveCount(1);
        await expect(page.locator('#select-active-profile')).toHaveValue(profile.id);
        await expect(page.locator('#select-active-profile option:checked')).toHaveText(profile.name);
        await expect(page.locator('#btn-delete-profile')).toHaveText('Удалить профиль');

        // The last profile is refused before any dialog can ask.
        await page.click('#btn-delete-profile');
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('#custom-alert-text')).toHaveText(
            'Невозможно удалить единственного зарегистрированного пациента!'
        );
        await page.click('#btn-close-custom-alert');
        await expect(page.locator('#custom-alert-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#select-active-profile option')).toHaveCount(1);
    });

    test('refuses an empty and a duplicate profile name', async ({ page }) => {
        await seed(page, []);
        await openDashboard(page);

        await page.click('#btn-add-profile');
        await expect(page.locator('#custom-alert-title')).toContainText('Предупреждение');
        await expect(page.locator('#custom-alert-text')).toHaveText('Имя пациента не может быть пустым!');
        await page.click('#btn-close-custom-alert');
        await expect(page.locator('#custom-alert-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#select-active-profile option')).toHaveCount(1);

        await page.fill('#input-new-profile', 'Тестовый пациент');
        await page.click('#btn-add-profile');
        await expect(page.locator('#custom-alert-text')).toHaveText(
            'Профиль пациента с именем «Тестовый пациент» уже существует!'
        );
        await page.click('#btn-close-custom-alert');
        await expect(page.locator('#select-active-profile option')).toHaveCount(1);
    });

    test('clears the patient history only on confirmation', async ({ page }) => {
        await seed(page, [gabor('g1', 1, 55), gabor('g2', 2, 45)]);
        await openDashboard(page);

        await page.click('#btn-clear-history');
        await expect(page.locator('#custom-confirm-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('#custom-confirm-text')).toContainText('Полностью очистить историю');
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(2);

        // Cancel keeps every session.
        await page.click('#btn-confirm-no');
        await expect(page.locator('#custom-confirm-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(2);

        // Escape answers like Cancel and leaves the dashboard open (`main:showCustomConfirm`).
        await page.click('#btn-clear-history');
        await expect(page.locator('#custom-confirm-modal')).toHaveClass(/modal-open/);
        await page.keyboard.press('Escape');
        await expect(page.locator('#custom-confirm-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#stats-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(2);

        await page.click('#btn-clear-history');
        await page.click('#btn-confirm-yes');
        await expect(page.locator('#custom-confirm-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#leaderboard-list')).toContainText('История пуста');
        await expect(page.locator('#progress-chart-container')).toContainText('Выполните минимум 2');
    });

    test('exports and re-imports a CSV report', async ({ page }) => {
        await seed(page, [gabor('g1', 1, 55, 6), gabor('g2', 2, 45, 8), rds('r1', 3, 2), synop('s1', 4, 6, 8)]);
        await openDashboard(page);

        const downloadPromise = page.waitForEvent('download');
        const exportButton = page.locator('#btn-export-csv');
        // All CSV action buttons share one layout: fixed left icon slot and a label
        // centered in its own column, staying single-line at every supported width.
        const actionLayouts = await exportButton.locator('xpath=..').locator('.icon-btn').evaluateAll((buttons) =>
            buttons.map((button) => {
                const buttonBox = button.getBoundingClientRect();
                const icon = button.querySelector('.icon-btn__icon')!;
                const iconBox = icon.getBoundingClientRect();
                const label = button.querySelector('.icon-btn__label')!;
                const labelBox = label.getBoundingClientRect();
                return {
                    text: (label.textContent ?? '').trim(),
                    iconCenterY: iconBox.top + iconBox.height / 2,
                    buttonCenterY: buttonBox.top + buttonBox.height / 2,
                    iconLeftGap: iconBox.left - buttonBox.left,
                    labelLeftGap: labelBox.left - iconBox.right,
                    labelRightGap: buttonBox.right - labelBox.right,
                    labelHeight: labelBox.height,
                    overflow: button.scrollWidth > button.clientWidth + 1,
                };
            })
        );
        expect(actionLayouts.map((entry) => entry.text)).toEqual(['Экспорт CSV', 'Импорт CSV', 'Очистить историю']);
        for (const layout of actionLayouts) {
            expect(Math.abs(layout.iconCenterY - layout.buttonCenterY)).toBeLessThan(0.75);
            expect(layout.iconLeftGap).toBeGreaterThanOrEqual(10);
            expect(layout.labelLeftGap).toBeGreaterThan(0);
            expect(layout.labelRightGap).toBeGreaterThan(0);
            expect(layout.labelHeight).toBeLessThan(24);
            expect(layout.overflow).toBe(false);
        }
        await page.click('#btn-export-csv');
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/^gabor_progress_.*\.csv$/);
        await expect(exportButton).toContainText('Файл сохранён');
        const status = exportButton.locator('[role="status"]');
        await expect(status).toHaveAttribute('aria-live', 'polite');
        expect(await status.innerText()).toBe('Файл сохранён');
        // The saved state keeps the fixed left icon slot: the green Twemoji check
        // lives there, the label stays centered in its own column.
        const savedLayout = await exportButton.evaluate((button) => {
            const buttonBox = button.getBoundingClientRect();
            const icon = button.querySelector('.icon-btn__icon')!;
            const iconBox = icon.getBoundingClientRect();
            const label = button.querySelector('.icon-btn__label')!;
            const labelBox = label.getBoundingClientRect();
            const style = getComputedStyle(icon);
            return {
                iconTag: icon.querySelector('svg')?.tagName.toLowerCase() ?? null,
                iconColor: style.color,
                iconCenterY: iconBox.top + iconBox.height / 2,
                buttonCenterY: buttonBox.top + buttonBox.height / 2,
                iconLeftGap: iconBox.left - buttonBox.left,
                labelLeftGap: labelBox.left - iconBox.right,
                labelRightGap: buttonBox.right - labelBox.right,
            };
        });
        expect(savedLayout.iconTag).toBe('svg');
        expect(savedLayout.iconColor).toBe('rgb(34, 197, 94)');
        expect(Math.abs(savedLayout.iconCenterY - savedLayout.buttonCenterY)).toBeLessThan(0.75);
        expect(savedLayout.iconLeftGap).toBeGreaterThanOrEqual(10);
        expect(savedLayout.labelLeftGap).toBeGreaterThan(0);
        expect(savedLayout.labelRightGap).toBeGreaterThan(0);
        await expect(status.locator('svg')).toHaveCount(0);

        const path = await download.path();
        expect(path).not.toBeNull();
        const csv = await fs.readFile(path as string, 'utf8');
        expect(csv.startsWith('\uFEFF')).toBe(true);

        const lines = csv.slice(1).split('\n');
        expect(lines[0]).toBe(
            [
                'Date',
                'Mode',
                'Lazy Eye Side',
                'Score/Total',
                'Accuracy %',
                'Gabor Stage',
                'Contrast Threshold %',
                'Contrast Balancer %',
                '10Hz Flicker',
                'Visual Crowding',
                'Peripheral Shift',
                'Permanent Cross',
                'Synop Deviation X (px)',
                'Synop Deviation Y (px)',
                'Synop Start Distance (px)',
                'Outcome',
                'RDS Dot Size (px)',
                'RDS Dot Density %',
                'RDS Disparity (px)',
            ].join(',')
        );
        // Newest first, one line per session, no trailing blank row.
        expect(lines).toHaveLength(5);
        expect(lines[1]).toContain('Вергенция');
        expect(lines[2]).toContain('Стереограмма');
        expect(lines[3]).toContain('45%');

        // The import lands and is acknowledged before the dashboard is usable again.
        await importAccepted(page, path as string, 4);
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(4);

        await page.click('#tab-rds');
        await expect(page.locator('#leaderboard-list-rds .leaderboard-item')).toHaveCount(2);
        await page.click('#tab-synop');
        await expect(page.locator('#leaderboard-list-synop .leaderboard-item')).toHaveCount(2);

        // Deterministic identifiers: importing the same report again does not clone rows.
        await importAccepted(page, path as string, 4);
        await page.waitForTimeout(250);
        await expect(page.locator('#leaderboard-list-synop .leaderboard-item')).toHaveCount(2);
        await page.click('#tab-gabor');
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(4);
    });

    test('asks before a csv import writes to the patient history', async ({ page }) => {
        await seed(page, [gabor('g1', 1, 55, 6)]);
        await openDashboard(page);

        const downloadPromise = page.waitForEvent('download');
        await page.click('#btn-export-csv');
        const path = await (await downloadPromise).path();

        // An empty history, so an accepted import is unmistakable.
        await page.click('#btn-clear-history');
        await page.click('#btn-confirm-yes');
        await expect(page.locator('#leaderboard-list')).toContainText('История пуста');

        // No: the confirmation names the count and the profile, and writes nothing.
        await page.setInputFiles('#input-import-csv', path as string);
        await expect(page.locator('#custom-confirm-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('#custom-confirm-title')).toContainText('Импорт тренировок');
        await expect(page.locator('#custom-confirm-text')).toHaveText(
            'Вы действительно хотите импортировать 1 сессий в активный профиль текущего пациента «Тестовый пациент»?'
        );
        await page.click('#btn-confirm-no');
        await expect(page.locator('#custom-confirm-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#custom-alert-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#leaderboard-list')).toContainText('История пуста');

        // Yes: the same file lands and the success alert reports the count.
        await page.setInputFiles('#input-import-csv', path as string);
        await page.click('#btn-confirm-yes');
        await expect(page.locator('#custom-alert-text')).toHaveText(
            'Успешно импортировано 1 сессий в активный профиль текущего пациента!'
        );
        await page.click('#btn-close-custom-alert');
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(1);
        await expect(page.locator('#leaderboard-list')).toContainText('Счёт: 6/10');
    });

    test('imports the legacy Russian export and refuses unknown files', async ({ page }) => {
        await seed(page, [gabor('g1', 1, 55, 6), gabor('g2', 2, 45, 8), rds('r1', 3, 2)]);
        await openDashboard(page);

        const downloadPromise = page.waitForEvent('download');
        await page.click('#btn-export-csv');
        const download = await downloadPromise;
        const path = await download.path();
        const csv = await fs.readFile(path as string, 'utf8');

        // The same report relabelled with the headers the legacy build wrote.
        const [header, ...dataRows] = csv.slice(1).split('\n');
        expect(header.startsWith('Date,Mode,')).toBe(true);
        const legacy = '\uFEFF' + [LEGACY_HEADERS.join(','), ...dataRows].join('\n');

        const clearHistory = async (): Promise<void> => {
            await page.click('#btn-clear-history');
            await page.click('#btn-confirm-yes');
            await expect(page.locator('#leaderboard-list')).toContainText('История пуста');
        };

        /** Clinical summary line of every row; the leading mode icon is rendered asynchronously. */
        const summaries = async (): Promise<string[]> =>
            (await page.locator('#leaderboard-list .leaderboard-item').allInnerTexts()).map(
                (text) => text.split('\n').find((line) => line.startsWith('Счёт:')) ?? ''
            );

        // Baseline: the canonical English report into an empty history.
        await clearHistory();
        await importAccepted(page, path as string, 3);
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(2);
        const english = await summaries();

        // A Russian file must land exactly the same sessions.
        await clearHistory();
        await importAccepted(page, {
            name: 'legacy.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from(legacy, 'utf8'),
        }, 3);
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(2);
        expect(await summaries()).toEqual(english);
        // The dates written in the file survive the import: the seed is from October 2025, not today.
        await expect(page.locator('#leaderboard-list .leaderboard-item').first()).toContainText('окт');

        // An unknown schema adds nothing and invents nothing.
        await importRefused(page, {
            name: 'garbage.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from('Name,Phone\nИван,123\n', 'utf8'),
        });
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(2);
        expect(await summaries()).toEqual(english);

        // A truncated row under a valid header is skipped, not turned into a 0/0 session.
        await importRefused(page, {
            name: 'truncated.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from(`${header}\n2026-11-20 10:30:00,OCCLUDER,LEFT\n`, 'utf8'),
        });
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(2);
        expect(await summaries()).toEqual(english);
    });

    test('switching the patient resets the live run into the new profile', async ({ page }) => {
        const patientA = { id: 'usr_a', name: 'Пациент А' };
        const patientB = { id: 'usr_b', name: 'Пациент Б' };
        await seedProfiles(page, [patientA, patientB], patientA.id);

        await page.goto('/');

        // One attempt is answered for A, then the sheet is opened from the next trial.
        await clickStart(page);
        await expect(page.locator('#btn-start')).toHaveText(REFLASH, { timeout: 4000 });
        await page.click('#btn-left');
        await expect(page.locator('#score-text')).toContainText(totals(1));
        await expect(page.locator('#btn-start')).toHaveText(REFLASH, { timeout: 6000 });

        // A profile switch must not carry A's running trial into B's record.
        await page.click('#btn-stats');
        await page.selectOption('#select-active-profile', patientB.id);
        await expect(page.locator('#score-text')).toContainText(totals(0));
        await page.click('#btn-close-stats');

        await clickStart(page);
        await expect(page.locator('#btn-start')).toHaveText(REFLASH, { timeout: 4000 });
        await page.click('#btn-left');
        await expect(page.locator('#score-text')).toContainText(totals(1));

        const rows = await storedSessions(page);
        const forA = rows.filter((row) => row.userId === patientA.id);
        const forB = rows.filter((row) => row.userId === patientB.id);
        expect(forA).toHaveLength(1);
        expect(forA[0].total).toBe(1);
        expect(forB).toHaveLength(1);
        // B's row is a fresh block: A's answered trial was not re-scored for B.
        expect(forB[0].total).toBe(1);
    });

    test('keeps one history row per live block and accumulates its totals', async ({ page }) => {
        await seed(page, []);
        await page.goto('/');

        await clickStart(page);
        await expect(page.locator('#btn-start')).toHaveText(REFLASH, { timeout: 4000 });
        await page.click('#btn-left');
        // The answer closed the trial: the auto-advance countdown names itself instead of
        // offering the next flash while it is already queued.
        await expect(page.locator('#btn-start')).toHaveText(RUNNING_FLASH, { timeout: 3000 });

        await expect(page.locator('#btn-start')).toHaveText(REFLASH, { timeout: 6000 });
        await page.click('#btn-left');
        await expect(page.locator('#score-text')).toContainText(totals(2));

        // Two attempts, one session: the repository UPSERTs the rotated-at-reset id.
        const rows = await storedSessions(page);
        expect(rows).toHaveLength(1);
        expect(rows[0].total).toBe(2);

        // The dashboard treats the block as one row, exactly like CSV and the chart.
        await page.click('#btn-stats');
        await expect(page.locator('#leaderboard-list .leaderboard-item')).toHaveCount(1);
    });

    test('stores live contrast as percentages and repairs the inflated history', async ({ page }) => {
        // A row the previous build wrote: `saveSession` received percentages and
        // stored them ×100 on top (contrast 2300, balance 3000).
        await seed(page, [{ ...gabor('bad', 1, 2300, 6), balance: 3000 }]);
        await page.goto('/');

        await clickStart(page);
        await expect(page.locator('#btn-start')).toHaveText(REFLASH, { timeout: 4000 });
        await page.click('#btn-left');
        await expect(page.locator('#score-text')).toContainText(totals(1));

        // The live write and the boot-time repair both land inside the contract.
        const rows = (await storedSessions(page)) as { id: string; contrast?: number; balance?: number }[];
        expect(rows).toHaveLength(2);
        for (const row of rows) {
            expect(row.contrast).toBeGreaterThan(0);
            expect(row.contrast).toBeLessThanOrEqual(100);
            expect(row.balance).toBeGreaterThanOrEqual(10);
            expect(row.balance).toBeLessThanOrEqual(100);
        }
        expect(rows.find((row) => row.id === 'bad')).toMatchObject({ contrast: 23, balance: 30 });

        // The dashboard axis stays clinical: top is the low contrast, bottom the high,
        // both within 1..100. The defect drew 1970% over 100%.
        await page.click('#btn-stats');
        await expect(page.locator('#progress-chart-container svg')).toHaveCount(1);
        const labels = await page.locator('#progress-chart-container svg text').allTextContents();
        const [top, bottom] = labels.map((label) => Number.parseFloat(label));
        expect(top).toBeGreaterThanOrEqual(1);
        expect(bottom).toBeLessThanOrEqual(100);
        expect(top).toBeLessThan(bottom);
        await expect(page.locator('#leaderboard-list')).not.toContainText('2300');

        // Export sees the repaired percentage, not the inflated value.
        const downloadPromise = page.waitForEvent('download');
        await page.click('#btn-export-csv');
        const path = await (await downloadPromise).path();
        const csv = await fs.readFile(path as string, 'utf8');
        expect(csv).not.toContain('3000');
        expect(csv).toContain('23%');
        expect(csv).toContain('30%');
    });

    test('keeps the paused shell coherent when the dashboard resets the block', async ({ page }) => {
        const patientA = { id: 'usr_a', name: 'Пациент А' };
        const patientB = { id: 'usr_b', name: 'Пациент Б' };
        await seedProfiles(page, [patientA, patientB], patientA.id);
        await page.goto('/');

        // A live session, paused by the clinician before the sheet is opened.
        await clickStart(page);
        await expect(page.locator('#btn-start')).toHaveText(REFLASH, { timeout: 4000 });
        await page.keyboard.press('p');
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'true');
        await expect(page.locator('#btn-start')).toBeDisabled();

        // The reset happens while the shell is paused: the stats trigger stays live
        // in that state, and `wasPausedBeforeOverlay` remembers the pause.
        await page.click('#btn-stats');
        await page.selectOption('#select-active-profile', patientB.id);
        await page.click('#btn-close-stats');

        // Flag and runtime must agree. Before f6bda44's follow-up the flag said
        // "running" while the runtime stayed paused: the trigger looked active and
        // swallowed every click.
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'true');
        await expect(page.locator('#pause-watermark')).toHaveClass(/active/);
        await expect(page.locator('#btn-start')).toBeDisabled();
        await expect(page.locator('#btn-left')).toBeDisabled();

        // One resume click brings the shell back to life...
        await page.click('#btn-pause');
        await expect(page.locator('#container')).toHaveAttribute('data-paused', 'false');
        await expect(page.locator('#pause-watermark')).not.toHaveClass(/active/);
        await expect(page.locator('#btn-start')).toBeEnabled();

        // ...and one Start click runs a real trial instead of being dead.
        await clickStart(page);
        await expect(page.locator('#btn-start')).toHaveText(REFLASH, { timeout: 4000 });
        await page.click('#btn-left');
        await expect(page.locator('#score-text')).toContainText(totals(1));
    });

    test('keeps the Gabor preset through export and import', async ({ page }) => {
        await seed(page, [gabor('g1', 1, 55, 6), { ...gabor('g2', 2, 45, 8), protocol: 'blitz' }]);
        await openDashboard(page);

        const downloadPromise = page.waitForEvent('download');
        await page.click('#btn-export-csv');
        const path = await (await downloadPromise).path();
        const csv = await fs.readFile(path as string, 'utf8');
        expect(csv).toContain('Повязка');
        expect(csv).toContain('Блиц');

        // Into an empty history, so the labels after the import are the imported ones.
        await page.click('#btn-clear-history');
        await page.click('#btn-confirm-yes');
        await expect(page.locator('#leaderboard-list')).toContainText('История пуста');

        await importAccepted(page, path as string, 2);
        const rows = page.locator('#leaderboard-list .leaderboard-item');
        await expect(rows).toHaveCount(2);
        await expect(page.locator('#leaderboard-list')).toContainText('Блиц');
        await expect(page.locator('#leaderboard-list')).toContainText('Повязка');
        await expect(page.locator('#leaderboard-list')).not.toContainText('Ручной');
    });

    test('renders a profile name as text, never as markup', async ({ page }) => {
        const hostile = {
            id: 'usr_xss',
            name: 'Ann <b>Bold</b> & <img src=x onerror="window.__profileInjected = true">',
        };
        await seedProfiles(page, [hostile, { id: 'usr_other', name: 'Второй' }], hostile.id);
        await page.goto('/');
        await page.click('#btn-stats');

        // A duplicate name speaks the name back: the alert must show it literally.
        await page.fill('#input-new-profile', hostile.name);
        await page.click('#btn-add-profile');
        const alert = page.locator('#custom-alert-text');
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/modal-open/);
        await expect(alert).toHaveText(`Профиль пациента с именем «${hostile.name}» уже существует!`);
        await expect(alert.locator('b')).toHaveCount(0);
        await expect(alert.locator('img')).toHaveCount(0);
        expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__profileInjected)).toBeUndefined();

        await page.click('#btn-close-custom-alert');

        // The confirmation of the deletion repeats the same user data in its body.
        await page.click('#btn-delete-profile');
        const confirm = page.locator('#custom-confirm-text');
        await expect(page.locator('#custom-confirm-modal')).toHaveClass(/modal-open/);
        await expect(confirm).toContainText(hostile.name);
        await expect(confirm.locator('b')).toHaveCount(0);
        await expect(confirm.locator('img')).toHaveCount(0);
        expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__profileInjected)).toBeUndefined();
        await page.click('#btn-confirm-no');
    });

    test('opens the clinical handbook', async ({ page }) => {
        await seed(page, []);
        await page.goto('/');
        await page.click('#btn-info');

        await expect(page.locator('#info-modal')).toHaveClass(/modal-open/);
        await expect(page.locator('body')).toHaveClass(/modal-is-open/);
        await expect(page.locator('#modalTitle')).toHaveText('Клиническое руководство GaborNeuroFit');

        // Four dictionary lists, with the reference number of items.
        await expect(page.locator('#info-gabor-list li')).toHaveCount(4);
        await expect(page.locator('#info-synop-list li')).toHaveCount(3);
        await expect(page.locator('#info-rds-list li')).toHaveCount(5);
        await expect(page.locator('#info-safety-list > li')).toHaveCount(3);
        await expect(page.locator('#info-safety-list ul.info-medals > li')).toHaveCount(2);
        await expect(page.locator('#info-safety-list')).toContainText('Медали:');
        await expect(page.locator('#info-gabor-list')).toContainText('саккаду');
        await expect(page.locator('#info-synop-list')).toContainText('фузионные резервы');
        await expect(page.locator('#info-rds-list')).toContainText('микро-стереопсиса');
        await expect(page.locator('#info-safety-list')).toContainText('спазм аккомодации');

        await page.click('#btn-close-modal');
        await expect(page.locator('#info-modal')).not.toHaveClass(/modal-open/);
        await expect(page.locator('#info-modal')).toBeHidden();
        await expect(page.locator('body')).not.toHaveClass(/modal-is-open/);
    });
});
