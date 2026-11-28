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
        `импортировать ${count} сессий в активный профиль текущего пациента "${profile}"`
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
            'Счет: 8/10 | Этап: 2 | Контраст: 45% | Глаз: Л'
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
            'Профиль пациента с именем "Тестовый пациент" уже существует!'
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
        await page.click('#btn-export-csv');
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/^gabor_progress_.*\.csv$/);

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
            'Вы действительно хотите импортировать 1 сессий в активный профиль текущего пациента "Тестовый пациент"?'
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
        await expect(page.locator('#leaderboard-list')).toContainText('Счет: 6/10');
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
                (text) => text.split('\n').find((line) => line.startsWith('Счет:')) ?? ''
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
        await expect(page.locator('#info-safety-list li')).toHaveCount(3);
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
