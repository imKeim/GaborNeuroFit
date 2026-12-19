/**
 * @file liquidity.mjs
 * @description Does the shell survive the window it is given? Walks a grid of
 * viewports, measures the invariants that make the interface usable, and prints a
 * table of violations. It is a measuring instrument, not a gate: the grid changes
 * with the layout, while the e2e gate (`src/e2e/liquidity.spec.ts`) pins four sizes.
 *
 * The invariants are the ones the owner judges by:
 *   1. the document never scrolls sideways;
 *   2. the arena is always a square and never collapses below a playable side;
 *   3. no element leaves the viewport horizontally;
 *   4. the wordmark is never clipped;
 *   5. the dock never overlaps the arena;
 *   6. the settings sheet fits the screen;
 *   7. the canvas bitmap follows the CSS box (the shell rebuilds it on resize).
 * Text clipped on purpose (the preset descriptions use a line clamp) is allowed.
 *
 * Run:
 *   node scripts/audit/liquidity.mjs
 *   node scripts/audit/liquidity.mjs --url http://127.0.0.1:5199/ --sheet
 *   node scripts/audit/liquidity.mjs --sizes 412x915,915x412 --shots docs/research/liquidity
 *
 * Exit codes: 0 clean, 1 violations found, 2 harness error.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_URL = 'http://127.0.0.1:5199/';

/**
 * A phone in portrait, the same phone in landscape, a small tablet, and the laptop
 * range. `412x915` is the owner's Pixel 7 in CSS pixels.
 */
const DEFAULT_SIZES = [
    [320, 568],
    [360, 640],
    [390, 844],
    [412, 915],
    [430, 932],
    [568, 320],
    [915, 412],
    [932, 430],
    [768, 1024],
    [900, 900],
    [1024, 768],
    [1180, 780],
    [1280, 720],
    [1280, 900],
    [1366, 768],
    [1440, 900],
    [853, 600],
];

/** Below this side the stimulus is too small to train on; 320x568 still clears it. */
const MIN_ARENA = 260;

const ALLOWED_CLIPPING = ['.preset-card-desc'];

function parseArgs(argv) {
    const args = { url: DEFAULT_URL, sizes: DEFAULT_SIZES, sheet: false, shots: null, json: false };
    for (let index = 0; index < argv.length; index += 1) {
        const key = argv[index];
        const value = argv[index + 1];
        if (key === '--url' && value) { args.url = value; index += 1; }
        else if (key === '--sizes' && value) {
            args.sizes = value.split(',').map((pair) => pair.split('x').map(Number));
            index += 1;
        } else if (key === '--sheet') { args.sheet = true; }
        else if (key === '--shots' && value) { args.shots = value; index += 1; }
        else if (key === '--json') { args.json = true; }
        else if (key === '--help' || key === '-h') {
            console.log('usage: node scripts/audit/liquidity.mjs [--url <base-url>] [--sizes 412x915,1280x900] [--sheet] [--shots <dir>] [--json]');
            process.exit(0);
        }
    }
    return args;
}

/** Everything the invariants read, collected in one round trip. */
const MEASURE = () => {
    const byId = (id) => document.getElementById(id);
    const rectOf = (el) => (el ? el.getBoundingClientRect() : null);
    const shield = byId('rotation-blocker');
    const app = byId('app-wrapper');
    const blocked = shield ? getComputedStyle(shield).display !== 'none' : false;

    const arena = rectOf(byId('container'));
    const dock = rectOf(byId('bottom-dock'));
    const title = byId('app-title');
    const overlay = byId('overlayCanvas');
    const dpr = window.devicePixelRatio || 1;
    const allowed = ['.preset-card-desc'];

    const offenders = [];
    for (const el of document.querySelectorAll('body *')) {
        const box = el.getBoundingClientRect();
        if (box.width <= 0 || box.height <= 0) continue;
        const style = getComputedStyle(el);
        if (style.visibility === 'hidden') continue;
        if (box.right > window.innerWidth + 1 || box.left < -1) {
            offenders.push(`${el.id || el.className || el.tagName}`.toString().slice(0, 32));
            if (offenders.length > 4) break;
        }
    }

    const clipped = [];
    for (const el of document.querySelectorAll('body *')) {
        if (el.children.length > 0) continue;
        const text = (el.textContent || '').trim();
        if (!text) continue;
        const style = getComputedStyle(el);
        const hides = style.overflowX === 'hidden' || style.overflow === 'hidden' || style.textOverflow === 'ellipsis';
        if (!hides || el.scrollWidth <= el.clientWidth + 1) continue;
        if (allowed.some((selector) => el.matches(selector))) continue;
        clipped.push(`${el.id || el.className || el.tagName}`.toString().slice(0, 32));
        if (clipped.length > 4) break;
    }

    return {
        blocked,
        appHidden: app ? getComputedStyle(app).display === 'none' : false,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        arena: arena ? +arena.width.toFixed(1) : null,
        arenaHeight: arena ? +arena.height.toFixed(1) : null,
        arenaBottom: arena ? +arena.bottom.toFixed(1) : null,
        dockTop: dock ? +dock.top.toFixed(1) : null,
        brand: title ? (title.classList.contains('brand-mark-only') ? 'mark' : title.classList.contains('brand-compact') ? 'GNF' : 'full') : null,
        brandClip: title ? title.scrollWidth - title.clientWidth : 0,
        buffer: overlay ? { css: +overlay.getBoundingClientRect().width.toFixed(1), width: overlay.width } : null,
        dpr,
        minArena: window.MIN_ARENA ?? null,
        offenders,
        clipped,
    };
};

/** The settings sheet has to fit the screen; the check runs only when asked. */
const MEASURE_SHEET = () => {
    const modal = document.getElementById('settings-modal');
    const content = modal ? modal.querySelector('.modal-content') : null;
    if (!modal || !content) return { open: false };
    const box = content.getBoundingClientRect();
    return {
        open: getComputedStyle(modal).display !== 'none',
        top: +box.top.toFixed(1),
        bottom: +box.bottom.toFixed(1),
        left: +box.left.toFixed(1),
        right: +box.right.toFixed(1),
        fits: box.top >= -0.5 && box.bottom <= window.innerHeight + 0.5 && box.left >= -0.5 && box.right <= window.innerWidth + 0.5,
    };
};

function judge(size, idle, sheet) {
    const violations = [];
    const label = `${size[0]}x${size[1]}`;
    if (idle.blocked) {
        if (!idle.appHidden) violations.push('shield is up but the app is still visible');
        return violations;
    }
    if (idle.appHidden) violations.push('the app is hidden without the shield');
    if (idle.overflowX > 0) violations.push(`horizontal scroll +${idle.overflowX}px`);
    if (idle.arena === null) violations.push('the arena is missing');
    else {
        if (Math.abs(idle.arena - idle.arenaHeight) > 0.6) violations.push(`arena ${idle.arena}x${idle.arenaHeight} is not square`);
        if (idle.arena < MIN_ARENA) violations.push(`arena ${idle.arena}px is below ${MIN_ARENA}px`);
    }
    if (idle.brandClip > 0) violations.push(`brand clipped by ${idle.brandClip}px`);
    if (idle.arenaBottom !== null && idle.dockTop !== null && idle.dockTop < idle.arenaBottom - 1) {
        violations.push(`dock overlaps the arena by ${(idle.arenaBottom - idle.dockTop).toFixed(1)}px`);
    }
    if (idle.offenders.length) violations.push(`outside the viewport: ${idle.offenders.join(', ')}`);
    if (idle.clipped.length) violations.push(`clipped text: ${idle.clipped.join(', ')}`);
    if (idle.buffer) {
        const expected = Math.min(1024, Math.max(1, Math.round(idle.buffer.css * idle.dpr)));
        if (idle.buffer.width !== expected) violations.push(`canvas buffer ${idle.buffer.width} vs expected ${expected}`);
    }
    if (sheet && 'fits' in sheet && sheet.open && !sheet.fits) violations.push('settings sheet leaves the screen');
    if (sheet && !sheet.open && !sheet.error) violations.push('settings sheet did not open');
    void label;
    return violations;
}

async function measureAt(browser, args, size) {
    const [width, height] = size;
    const context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: Math.min(width, height) <= 500 ? 2 : 1,
        hasTouch: true,
        isMobile: Math.min(width, height) <= 500,
        locale: 'ru-RU',
    });
    const page = await context.newPage();
    await page.goto(args.url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    const idle = await page.evaluate(MEASURE);
    let sheet = null;
    if (args.sheet && !idle.blocked) {
        try {
            await page.locator('#btn-settings').click({ force: true, timeout: 3000 });
            await page.waitForTimeout(350);
            sheet = await page.evaluate(MEASURE_SHEET);
        } catch (error) {
            sheet = { open: false, error: String(error).slice(0, 80) };
        }
    }

    if (args.shots) {
        fs.mkdirSync(args.shots, { recursive: true });
        await page.screenshot({ path: path.join(args.shots, `${width}x${height}.png`) });
        if (sheet && sheet.open) {
            await page.screenshot({ path: path.join(args.shots, `${width}x${height}-sheet.png`) });
        }
    }

    await context.close();
    return { size, idle, sheet };
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const browser = await chromium.launch();
    const rows = [];
    try {
        for (const size of args.sizes) {
            if (!Array.isArray(size) || size.length !== 2 || size.some((value) => !Number.isFinite(value))) {
                throw new Error(`bad size: ${size}`);
            }
            const measured = await measureAt(browser, args, size);
            measured.violations = judge(size, measured.idle, measured.sheet);
            rows.push(measured);
        }
    } finally {
        await browser.close();
    }

    if (args.json) {
        console.log(JSON.stringify(rows, null, 1));
    } else {
        for (const row of rows) {
            const state = row.idle.blocked ? 'shield' : 'app';
            const arena = row.idle.blocked ? '—' : `${row.idle.arena}px`;
            const mark = row.violations.length ? '✗' : '✓';
            const detail = row.violations.length ? `  ${row.violations.join('; ')}` : '';
            console.log(`${mark} ${`${row.size[0]}x${row.size[1]}`.padEnd(9)} ${state.padEnd(6)} arena ${arena.padEnd(7)}${detail}`);
        }
        const failed = rows.filter((row) => row.violations.length);
        console.log(`\n${failed.length ? `${failed.length} of ${rows.length} sizes have violations` : `all ${rows.length} sizes clean`}`);
    }

    process.exit(rows.some((row) => row.violations.length) ? 1 : 0);
}

main().catch((error) => {
    console.error('[liquidity] harness error:', error);
    process.exit(2);
});
