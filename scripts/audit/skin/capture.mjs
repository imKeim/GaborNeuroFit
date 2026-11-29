/**
 * @file capture.mjs
 * @description Captures one screenshot plus one DOM snapshot per application
 * state into a directory. Used to freeze the legacy look of `main@a77e82e` and,
 * later, to shoot the restored build for the pixel/DOM diff.
 *
 * Run:
 *   node scripts/audit/skin/capture.mjs --url http://localhost:5300/ --out docs/research/skin/ref --states all
 *   node scripts/audit/skin/capture.mjs --url http://localhost:5199/ --out docs/research/skin/cur --states idle,stats
 *
 * Determinism:
 * - Chromium, viewport 1280x900 (mobile states override it), DPR 1.
 * - Reduced motion emulation, a seeded localStorage fixture, `networkidle` + 400 ms.
 * - Playwright's fake clock is installed before navigation and paused after boot,
 *   so transient FSM states (a 240 ms Gabor flash) can be captured at all and
 *   every timer-driven transition happens at an exact, repeatable moment.
 * - Canvas rectangles are stored as mask metadata: canvas pixels are random by
 *   design and are excluded from the pixel comparison.
 *
 * Missing selectors are not fatal: the state is written as
 * `{ state, error: 'selector not found' }` so diff.mjs can report it.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_VIEWPORT, FIXTURE_STORAGE, STATES, findState } from './states.mjs';

const SELECTOR_ERROR = 'selector not found';
const RANDOM_SEED = 0x6e2f1a3;
const READINESS_TIMEOUT_MS = 10000;

class StateCaptureError extends Error {
    constructor(message) {
        super(message);
        this.name = 'StateCaptureError';
    }
}

function parseArgs(argv) {
    const parsed = { states: 'all' };
    for (let index = 0; index < argv.length; index++) {
        const flag = argv[index];
        const value = argv[index + 1];
        if (flag === '--url' || flag === '--out' || flag === '--states') {
            if (!value) throw new Error(`missing value for ${flag}`);
            parsed[flag.slice(2)] = value;
            index++;
        } else if (flag === '--help' || flag === '-h') {
            parsed.help = true;
        } else {
            throw new Error(`unknown argument: ${flag}`);
        }
    }
    return parsed;
}

function resolveStates(requested) {
    if (!requested || requested === 'all') return STATES;
    const names = requested.split(',').map((name) => name.trim()).filter(Boolean);
    const unknown = names.filter((name) => !findState(name));
    if (unknown.length > 0) {
        throw new Error(`unknown state(s): ${unknown.join(', ')}. Known: ${STATES.map((s) => s.name).join(', ')}`);
    }
    return names.map((name) => findState(name));
}

/** @description Clicks like a user, without moving the mouse (no hover artefacts). */
async function clickSelector(page, selector) {
    const target = await page.evaluate((query) => {
        const element = document.querySelector(query);
        if (!element) return { found: false };
        return { found: true, disabled: Boolean(element.disabled) };
    }, selector);
    if (!target.found) throw new StateCaptureError(SELECTOR_ERROR);
    // A disabled button swallows `.click()` silently; that would produce a
    // screenshot of the previous state while claiming otherwise.
    if (target.disabled) throw new StateCaptureError(`element is disabled: ${selector}`);
    await page.evaluate((query) => {
        const element = document.querySelector(query);
        if (element instanceof HTMLElement) element.click();
    }, selector);
    await page.waitForTimeout(20);
}

async function scrollElement(page, { selector, position }) {
    const found = await page.evaluate((query) => Boolean(document.querySelector(query)), selector);
    if (!found) throw new StateCaptureError(SELECTOR_ERROR);
    await page.evaluate(({ query, target }) => {
        const element = document.querySelector(query);
        if (!(element instanceof HTMLElement)) return;
        element.scrollTop = target === 'bottom' ? element.scrollHeight : Number(target);
    }, { query: selector, target: position });
    await page.waitForTimeout(20);
}

async function runStep(page, step, stateName) {
    if (step.click) return clickSelector(page, step.click);
    if (typeof step.advance === 'number') return page.clock.runFor(step.advance);
    if (typeof step.wait === 'number') return page.waitForTimeout(step.wait);
    if (step.scroll) return scrollElement(page, step.scroll);
    if (typeof step.script === 'function') return step.script(page, clickSelector);
    throw new Error(`state "${stateName}" has an unsupported step: ${JSON.stringify(step)}`);
}

/** @description Structural DOM snapshot: tag/id/class/data only, no text, no style. */
function readTree() {
    const readData = (element) => {
        const data = {};
        for (const attribute of Array.from(element.attributes)) {
            if (attribute.name.startsWith('data-')) data[attribute.name.slice('data-'.length)] = attribute.value;
        }
        return data;
    };
    const readNode = (element) => ({
        tag: element.tagName.toLowerCase(),
        id: element.id || null,
        class: Array.from(element.classList ?? []),
        data: readData(element),
        children: Array.from(element.children).map(readNode),
    });
    return readNode(document.body);
}

/** @description Canvas rectangles in CSS pixels, i.e. screenshot pixels at DPR 1. */
function readCanvasMasks() {
    return Array.from(document.querySelectorAll('canvas'))
        .map((canvas) => canvas.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0)
        .map((rect) => ({
            x: Math.max(0, Math.floor(rect.left) - 1),
            y: Math.max(0, Math.floor(rect.top) - 1),
            width: Math.ceil(rect.width) + 2,
            height: Math.ceil(rect.height) + 2,
        }));
}

/**
 * @description Blocks until the page is safe to photograph: web fonts are settled,
 * every image has finished decoding and one frame has been produced. An unfinished
 * webfont or twemoji asset is rendered as a fallback glyph and reported later as a
 * difference that has nothing to do with the UI.
 *
 * The fake clock is frozen at this point, so images are polled from Node and the
 * frame is produced by advancing the clock by one tick.
 */
async function waitForRenderReady(page) {
    const fontsSettled = await Promise.race([
        page.evaluate(() => document.fonts.ready.then(() => true)).catch(() => false),
        new Promise((resolve) => {
            const timer = setTimeout(() => resolve(false), READINESS_TIMEOUT_MS);
            timer.unref?.();
        }),
    ]);
    if (!fontsSettled) throw new StateCaptureError('document.fonts.ready did not settle');

    // `document.fonts.check()` alone is not enough: it returns true as soon as *some*
    // font can render the text, so a failed webfont request still passes. Require an
    // actually loaded FontFace of the design family as well.
    const fontLoaded = await page.evaluate(() => {
        const loadedFace = Array.from(document.fonts)
            .some((face) => face.family.replace(/["']/g, '') === 'Overpass' && face.status === 'loaded');
        return document.fonts.check('16px Overpass') && loadedFace;
    });
    if (!fontLoaded) throw new StateCaptureError('font family "Overpass" is not loaded');

    const deadline = Date.now() + READINESS_TIMEOUT_MS;
    for (;;) {
        const images = await page.evaluate(() => Array.from(document.images).map((image) => ({
            src: image.currentSrc || image.src,
            complete: image.complete,
            broken: image.complete && image.naturalWidth === 0 && Boolean(image.getAttribute('src')),
        })));
        const broken = images.filter((image) => image.broken).map((image) => image.src).slice(0, 3);
        if (broken.length > 0) throw new StateCaptureError(`images failed to load: ${broken.join(', ')}`);
        const pending = images.filter((image) => !image.complete).map((image) => image.src).slice(0, 3);
        if (pending.length === 0) break;
        if (Date.now() > deadline) throw new StateCaptureError(`images still loading: ${pending.join(', ')}`);
        await page.waitForTimeout(50);
    }

    await page.evaluate(() => {
        window.__gnfFramePainted = false;
        requestAnimationFrame(() => {
            window.__gnfFramePainted = true;
        });
    });
    await page.clock.runFor(20);
    const painted = await page.evaluate(() => window.__gnfFramePainted === true);
    if (!painted) throw new StateCaptureError('render frame did not run');
}

async function captureState(browser, url, outDir, state) {
    const viewport = state.viewport ?? DEFAULT_VIEWPORT;
    const storage = { ...FIXTURE_STORAGE, ...(state.storage ?? {}) };
    const context = await browser.newContext({
        viewport,
        deviceScaleFactor: 1,
        locale: 'ru-RU',
        // Fixed zone: the dashboard prints session dates, and the reference must
        // not depend on the machine that captured it.
        timezoneId: 'UTC',
    });
    const pngPath = path.join(outDir, `${state.name}.png`);
    const jsonPath = path.join(outDir, `${state.name}.json`);
    let page;

    try {
        page = await context.newPage();
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.clock.install();
        await page.addInitScript(({ seed, fixture }) => {
            // Deterministic PRNG (mulberry32): Gabor orientations decide whether an
            // answer is correct, and correctness moves the contrast staircase. A fixed
            // seed keeps the score badge identical between captures.
            let state = seed >>> 0;
            Math.random = () => {
                state = (state + 0x6d2b79f5) | 0;
                let value = Math.imul(state ^ (state >>> 15), 1 | state);
                value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
                return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
            };
            for (const [key, value] of Object.entries(fixture)) localStorage.setItem(key, value);
        }, { seed: RANDOM_SEED, fixture: storage });

        await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
        await page.waitForTimeout(400); // settle after networkidle (fonts, first paint)

        const bootedAt = await page.evaluate(() => Date.now());
        await page.clock.pauseAt(bootedAt + 500);
        await page.evaluate(() => window.scrollTo(0, 0));

        // Raster normalisation: the stylesheet promotes many nodes with
        // `will-change` / `backface-visibility`. Chromium then sometimes re-rasterises
        // a promoted layer and sometimes filters the cached texture, which flips text
        // antialiasing by a few levels between identical runs. Dropping the hints makes
        // rasterisation single-pass and repeatable; layout, colours and geometry stay
        // untouched.
        await page.addStyleTag({ content: '* { will-change: auto !important; backface-visibility: visible !important; }' });

        for (const step of state.steps) {
            await runStep(page, step, state.name);
        }

        await page.waitForTimeout(150);
        await waitForRenderReady(page);
        await page.screenshot({ path: pngPath, animations: 'disabled' });

        const result = {
            state: state.name,
            viewport,
            masks: await page.evaluate(readCanvasMasks),
            tree: await page.evaluate(readTree),
        };
        fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2));
        return { state: state.name, ok: true };
    } catch (error) {
        if (fs.existsSync(pngPath)) fs.rmSync(pngPath);
        if (!(error instanceof StateCaptureError)) throw error;
        fs.writeFileSync(jsonPath, JSON.stringify({ state: state.name, error: error.message }, null, 2));
        return { state: state.name, ok: false, error: error.message };
    } finally {
        await context.close();
    }
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    if (args.help || !args.url || !args.out) {
        console.log('usage: node scripts/audit/skin/capture.mjs --url <base-url> --out <dir> [--states all|idle,stats]');
        process.exitCode = args.help ? 0 : 1;
        return;
    }

    const states = resolveStates(args.states);
    const outDir = path.resolve(args.out);
    fs.mkdirSync(outDir, { recursive: true });

    const browser = await chromium.launch({
        headless: true,
        args: [
            '--enable-unsafe-swiftshader',
            '--use-gl=angle',
            '--use-angle=swiftshader',
            // Deterministic text rasterisation: grayscale AA everywhere (no LCD
            // subpixel) and no hinting, so glyphs do not depend on which layers the
            // compositor happens to promote. WebGL still runs on SwiftShader.
            '--disable-lcd-text',
            '--font-render-hinting=none',
            '--force-color-profile=srgb',
            // Whole-pixel glyph origins: fractional subpixel offsets make Chromium
            // pick between neighbouring rasterisations from run to run.
            '--disable-font-subpixel-positioning',
            // Software compositing: the GPU path sometimes filters a cached layer
            // texture at a fractional offset and sometimes re-rasterises it, which
            // moves glyph antialiasing by a few levels between identical runs.
            '--disable-gpu-compositing',
        ],
    });

    const results = [];
    try {
        for (const state of states) {
            const result = await captureState(browser, args.url, outDir, state);
            results.push(result);
            console.log(`${result.state}: ${result.ok ? 'captured' : result.error}`);
        }
    } finally {
        await browser.close();
    }

    const missing = results.filter((result) => !result.ok);
    console.log(`captured ${results.length - missing.length}/${results.length} states into ${outDir}`);
    if (missing.length > 0) {
        console.log(`missing selectors in: ${missing.map((result) => result.state).join(', ')}`);
    }
}

main().catch((error) => {
    console.error(`capture failed: ${error.message}`);
    process.exitCode = 1;
});
