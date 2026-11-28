/**
 * @file capture-baseline.mjs
 * @description Снимает эталонные скриншоты всех ключевых экранов приложения.
 * Запуск: node scripts/audit/capture-baseline.mjs [outputDir]
 * Требует запущенного сервера: npx vite --port 5199 --strictPort
 * URL переопределяется переменной GNF_URL.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.GNF_URL ?? 'http://localhost:5199/';
const OUT = path.resolve(process.argv[2] ?? 'docs/research/baseline');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
page.setDefaultTimeout(8000);

const logs = [];
page.on('console', (message) => {
  if (message.type() === 'error') logs.push(`[console] ${message.text()}`);
});
page.on('pageerror', (error) => logs.push(`[pageerror] ${error.message}`));

const shot = async (name) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
};

const readState = () => page.evaluate(() => ({
  ...document.getElementById('container')?.dataset,
  startLabel: document.getElementById('vue-btn-start')?.textContent?.trim(),
  startDisabled: document.getElementById('vue-btn-start')?.disabled,
  curtain: document.getElementById('calibration-curtain')?.className,
}));

try {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  await shot('01-main');

  await page.click('#btn-settings');
  await shot('02-settings-gabor');
  const tabs = page.locator('.modal-tab-bar .tab-btn');
  await tabs.nth(1).click();
  await shot('03-settings-synop');
  await tabs.nth(2).click();
  await shot('04-settings-rds');
  await tabs.nth(0).click();
  await page.locator('.modal-scroll-body').first().evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await shot('05-settings-gabor-bottom');
  await page.locator('.modal-open .close-btn').last().click();
  await page.waitForTimeout(600);

  await page.click('#btn-stats');
  await shot('06-stats');
  await page.click('#btn-close-stats');
  await page.waitForTimeout(400);

  await page.click('#btn-info');
  await shot('07-info');
  await page.click('#btn-close-modal');
  await page.waitForTimeout(400);

  await page.click('#btn-start, #vue-btn-start');
  await page.waitForTimeout(260);
  await shot('08-trial-visible');
  await page.waitForTimeout(500);
  await shot('09-trial-awaiting');
  await page.click('#btn-left');
  await shot('10-feedback');
  await page.waitForTimeout(1600);
  await shot('11-after-autoadvance');

  await page.keyboard.press('p');
  await shot('12-paused');
  await page.keyboard.press('p');
  await page.waitForTimeout(300);

  await page.click('#btn-settings');
  await page.waitForTimeout(400);
  await page.locator('.modal-tab-bar .tab-btn').nth(2).click();
  await page.locator('.modal-open .close-btn').last().click();
  await page.waitForTimeout(1000);
  await shot('13-rds-idle');
  await page.click('#btn-start, #vue-btn-start');
  await page.waitForTimeout(600);
  await shot('14-rds-stimulus');

  await page.click('#btn-settings');
  await page.waitForTimeout(400);
  await page.locator('.modal-tab-bar .tab-btn').nth(1).click();
  await page.locator('.modal-open .close-btn').last().click();
  await page.waitForTimeout(1000);
  await shot('15-synop-idle');
  await page.click('#btn-start, #vue-btn-start');
  await page.waitForTimeout(700);
  await shot('16-synop-align');

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ url: BASE_URL, state: await readState(), logs }, null, 2));
} finally {
  await browser.close();
}

if (logs.length > 0) {
  console.error(logs.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`baseline captured: ${fs.readdirSync(OUT).filter((f) => f.endsWith('.png')).length} screenshots`);
}
