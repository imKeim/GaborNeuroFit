import { test, expect } from '@playwright/test';

/**
 * Task 15 acceptance: the dashboard reads real sessions, charts them, switches
 * modality tabs, manages profiles and round-trips a CSV; the handbook renders.
 */
test.describe('reactive shell: dashboard and handbook', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'download and canvas checks run on Chromium');

    const profile = { id: 'usr_test', name: 'Test Patient', createdAt: 1 };

    const gaborSession = (id: string, timestamp: number, contrast: number) => ({
        id,
        userId: profile.id,
        timestamp,
        protocol: 'occlusion',
        score: 7,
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

    const seed = async (page: import('@playwright/test').Page): Promise<void> => {
        const sessions = [gaborSession('g1', 1000, 50), gaborSession('g2', 2000, 40)];
        await page.addInitScript(({ patient, storedSessions }) => {
            window.localStorage.setItem('gabor_db_profiles', JSON.stringify([patient]));
            window.localStorage.setItem('gabor_db_active_uid', patient.id);
            window.localStorage.setItem('gabor_db_sessions', JSON.stringify(storedSessions));
        }, { patient: profile, storedSessions: sessions });
    };

    test('charts sessions, switches tabs and manages profiles', async ({ page }) => {
        await seed(page);
        await page.goto('/?shell=next');

        await page.click('#shell-stats');
        await expect(page.locator('#shell-stats-modal')).toBeVisible();
        await expect(page.locator('#dash-profile')).toHaveValue(profile.id);
        await expect(page.locator('#dash-chart svg polyline')).toBeVisible();
        await expect(page.locator('.dash__item-line').first()).toContainText(/Score:.*Stage:/);

        await page.click('[data-dash-tab="rds"]');
        await expect(page.locator('#dash-chart svg')).toHaveCount(0);
        await expect(page.locator('#dash-chart')).toContainText(/Complete at least 2|минимум 2/i);

        await page.click('[data-dash-tab="gabor"]');
        await page.fill('#dash-name', 'Second Patient');
        await page.click('#dash-add');
        await expect(page.locator('#dash-profile option')).toHaveCount(2);
    });

    test('exports and re-imports a CSV report', async ({ page }) => {
        await seed(page);
        await page.goto('/?shell=next');
        await page.click('#shell-stats');

        const downloadPromise = page.waitForEvent('download');
        await page.click('#dash-export');
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/^gabor_progress_.*\.csv$/);

        await page.setInputFiles('#dash-import-file', await download.path());
        await expect(page.locator('#dash-message')).toContainText(/\d+/);
    });

    test('opens the clinical handbook', async ({ page }) => {
        await page.goto('/?shell=next');
        await page.click('#shell-info');

        await expect(page.locator('#shell-info-modal')).toBeVisible();
        await expect(page.locator('#shell-info-modal .info__section')).toHaveCount(5);
        await expect(page.locator('#shell-info-modal .info__heading').first()).not.toBeEmpty();

        await page.click('#shell-info-ok');
        await expect(page.locator('#shell-info-modal')).toHaveCount(0);
    });
});


