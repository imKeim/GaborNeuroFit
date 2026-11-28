/**
 * @file capture-acceptance.mjs
 * @description Captures the post-refactor acceptance screenshots for the reactive
 * shell. Run: node scripts/audit/capture-acceptance.mjs [outputDir]
 * Requires a running dev server (GNF_URL, default http://localhost:5199/).
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.GNF_URL ?? 'http://localhost:5199/';
const OUT = path.resolve(process.argv[2] ?? 'docs/research/after');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});

const errors = [];
const profile = { id: 'usr_acceptance', name: 'Acceptance Patient', createdAt: 1 };
const session = (id, timestamp, contrast, level) => ({
    id, userId: profile.id, timestamp, protocol: 'occlusion', score: 7, total: 10, level, contrast,
    speed: 'adaptive', isAnaglyph: false, balance: 30, lazyEyeSide: 'left', isFlickerEnabled: false,
    isCrowdingEnabled: false, isPeripheralEnabled: false, isPermanentCrossEnabled: false, flankerDistanceCoeff: 2,
});

const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
page.setDefaultTimeout(8000);
page.on('pageerror', (error) => errors.push(`[pageerror] ${error.message}`));
page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`[console] ${message.text()}`);
});

await page.addInitScript(({ patient, sessions }) => {
    localStorage.setItem('gnf.settings.v2', JSON.stringify({
        version: 2,
        system: { mode: 'gabor', lang: 'ru', muted: true, monoAudio: false },
        gabor: { timerLimitMinutes: 0 },
    }));
    localStorage.setItem('gabor_db_profiles', JSON.stringify([patient]));
    localStorage.setItem('gabor_db_active_uid', patient.id);
    localStorage.setItem('gabor_db_sessions', JSON.stringify(sessions));
}, {
    patient: profile,
    sessions: [session('a1', 1000, 55, 1), session('a2', 2000, 45, 2), session('a3', 3000, 35, 3)],
});

const shot = async (name) => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
};

await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
await shot('01-gabor-idle');

await page.click('#shell-settings');
await shot('02-settings-general');
await page.click('[data-preset="flicker"]');
await shot('03-settings-preset-flicker');
await page.click('#btn-fusion-test');
await shot('04-alignment-test');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

await page.click('#shell-stats');
await shot('05-dashboard');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

await page.click('#shell-info');
await shot('06-handbook');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

await page.click('#shell-settings');
await page.click('[data-tab="rds"]');
await page.click('#settings-ok');
await page.waitForTimeout(600);
await shot('07-rds');

await page.click('#shell-settings');
await page.click('[data-tab="synoptophore"]');
await page.click('#settings-ok');
await page.click('#shell-primary');
await page.waitForTimeout(500);
await shot('08-synoptophore-align');

const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const phone = await mobile.newPage();
await phone.addInitScript(({ patient }) => {
    localStorage.setItem('gabor_db_profiles', JSON.stringify([patient]));
    localStorage.setItem('gabor_db_active_uid', patient.id);
}, { patient: profile });
await phone.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
await phone.waitForTimeout(1200);
await phone.screenshot({ path: path.join(OUT, '09-mobile-portrait.png') });

await phone.setViewportSize({ width: 844, height: 390 });
await phone.waitForTimeout(400);
await phone.screenshot({ path: path.join(OUT, '10-mobile-landscape.png') });

fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ url: BASE_URL, errors }, null, 2));
await browser.close();

if (errors.length > 0) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
} else {
    console.log(`acceptance captured: ${fs.readdirSync(OUT).filter((file) => file.endsWith('.png')).length} screenshots`);
}
