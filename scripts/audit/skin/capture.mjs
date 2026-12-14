/**
 * @file capture.mjs
 * @description Captures one screenshot, one DOM snapshot and one computed-style
 * snapshot per application state into a directory. Used to freeze the legacy look
 * of `main@a77e82e` and, later, to shoot the restored build for the pixel/DOM diff
 * and for the semantic CSS gate.
 *
 * Run:
 *   node scripts/audit/skin/capture.mjs --url http://localhost:5300/ --out docs/research/skin/ref --states all
 *   node scripts/audit/skin/capture.mjs --url http://localhost:5199/ --out docs/research/skin/cur --states idle,stats
 *
 * The computed-style artifact (`<state>.styles.json`) is the semantic side of the
 * gate: operation 2 may rewrite the CSS source, but the resolved values of every
 * node must stay identical. The screenshot/DOM artifacts are unchanged by this
 * layer, so the 16-state pixel parity keeps working against the same reference.
 *
 * `--mutate` is the sensitivity self-test only: it injects one runtime override
 * *after* the screenshot and the DOM snapshot, so the pixel artifacts stay clean
 * and only the style diff fails. It is refused for the committed reference tree.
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
import { fileURLToPath } from 'node:url';
import { DEFAULT_VIEWPORT, FIXTURE_STORAGE, STATES, findState } from './states.mjs';

const SELECTOR_ERROR = 'selector not found';
const RANDOM_SEED = 0x6e2f1a3;
const READINESS_TIMEOUT_MS = 10000;

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const COMMITTED_SKIN_DIR = path.join(REPO_ROOT, 'docs', 'research', 'skin');

/**
 * @description One runtime override for the sensitivity self-test. `opacity` is
 * not inherited, so exactly one node (`body`) changes: the diff must print one
 * specific line and nothing else. Never applied unless `--mutate` is passed.
 */
const MUTATION_CSS = 'body { opacity: 0.97 !important; }';

/**
 * @description Fixed, documented property list of the semantic gate. The order is
 * the property index stored in every `<state>.styles.json` row. Colours are
 * resolved values, never custom-property names (decision D4): a token rename that
 * keeps the resolved value invisible is exactly what the gate must allow.
 */
const STYLE_PROPERTIES = [
    // Colour
    'color',
    'background-color',
    'background-image',
    'border-top-color',
    'border-right-color',
    'border-bottom-color',
    'border-left-color',
    // Borders
    'border-top-width',
    'border-right-width',
    'border-bottom-width',
    'border-left-width',
    'border-top-style',
    'border-right-style',
    'border-bottom-style',
    'border-left-style',
    'border-radius',
    // Type
    'font-family',
    'font-size',
    'font-weight',
    'font-style',
    'line-height',
    'letter-spacing',
    'text-align',
    'text-transform',
    'text-decoration-color',
    // Box
    'width',
    'height',
    'min-width',
    'min-height',
    'max-width',
    'max-height',
    'margin-top',
    'margin-right',
    'margin-bottom',
    'margin-left',
    'padding-top',
    'padding-right',
    'padding-bottom',
    'padding-left',
    'gap',
    'row-gap',
    'column-gap',
    // Layout
    'display',
    'position',
    'top',
    'right',
    'bottom',
    'left',
    'flex-direction',
    'flex-wrap',
    'flex-grow',
    'flex-shrink',
    'flex-basis',
    'grid-template-columns',
    'grid-template-rows',
    'grid-auto-columns',
    'grid-auto-rows',
    'grid-auto-flow',
    'grid-column-start',
    'grid-column-end',
    'grid-row-start',
    'grid-row-end',
    'overflow-x',
    'overflow-y',
    'visibility',
    'opacity',
    'z-index',
    // Effects
    'box-shadow',
    'text-shadow',
    'filter',
    'transform',
];

/**
 * @description Pseudo-element subset. Identity is the node path plus `::before`
 * or `::after`; only generated boxes (`content !== 'none'`) are recorded.
 */
const PSEUDO_PROPERTIES = [
    'content',
    'color',
    'background-color',
    'font-size',
    'font-weight',
    'width',
    'height',
];

/**
 * @description Elements that are not interface. Kept out of the style snapshot so
 * a `<style>` injected by the harness (or an extension) cannot fake a diff; their
 * siblings are re-indexed exactly like `diff.mjs` re-indexes around `<script>`.
 */
const SKIPPED_TAGS = ['script', 'style', 'link', 'meta'];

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
        } else if (flag === '--mutate') {
            parsed.mutate = true;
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
 * @description Computed-style snapshot of the whole `<body>`.
 *
 * Layout of one state file:
 *   { state, properties, pseudoProperties, values, nodes: [[path, [valueIndex...]]] }
 * `values` is a per-state string dictionary, so repeated colours/metrics are
 * stored once and the rows stay integers; `styles-diff.mjs` decodes the same way.
 *
 * Determinism: the screenshots are taken with `animations: 'disabled'`, which
 * fast-forwards finite animations and cancels infinite ones to their base state.
 * The style read repeats that treatment (`finish()` finite, `cancel()` infinite)
 * so a pulsing button reports the same `transform`/`box-shadow` as its screenshot
 * instead of whatever phase of the pulse the reader happened to hit.
 */
function readStyles({ properties, pseudoProperties, skippedTags }) {
    for (const animation of document.getAnimations()) {
        try {
            const endTime = animation.effect?.getComputedTiming().endTime;
            if (Number.isFinite(endTime)) animation.finish();
            else animation.cancel();
        } catch {
            // Detached or non-seekable animation: leave it, it cannot be a layer.
        }
    }

    const isSkipped = (element) => skippedTags.includes(element.tagName.toLowerCase());

    /** Same positional segment language as `diff.mjs`: `tag#id[n]`. */
    const childSegments = (children) => {
        const tagCounts = new Map();
        for (const child of children) {
            const tag = child.tagName.toLowerCase();
            tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
        }
        const seen = new Map();
        return children.map((child) => {
            const tag = child.tagName.toLowerCase();
            const index = (seen.get(tag) ?? 0) + 1;
            seen.set(tag, index);
            let segment = tag;
            if (child.id) segment += `#${child.id}`;
            else if ((tagCounts.get(tag) ?? 0) > 1) segment += `[${index}]`;
            return segment;
        });
    };

    const readValues = (computed, names) => names.map((name) => computed.getPropertyValue(name));

    const rows = [];
    const visit = (element, pathSegments) => {
        const computed = window.getComputedStyle(element);
        rows.push([pathSegments.join(' > '), readValues(computed, properties)]);
        for (const pseudo of ['::before', '::after']) {
            const pseudoStyle = window.getComputedStyle(element, pseudo);
            if (pseudoStyle.getPropertyValue('content') === 'none') continue;
            rows.push([`${pathSegments.join(' > ')}${pseudo}`, readValues(pseudoStyle, pseudoProperties)]);
        }
        const children = Array.from(element.children).filter((child) => !isSkipped(child));
        const segments = childSegments(children);
        children.forEach((child, index) => visit(child, [...pathSegments, segments[index]]));
    };
    visit(document.body, ['body']);

    const values = [];
    const valueIndex = new Map();
    const intern = (value) => {
        let index = valueIndex.get(value);
        if (index === undefined) {
            index = values.length;
            values.push(value);
            valueIndex.set(value, index);
        }
        return index;
    };

    return {
        properties,
        pseudoProperties,
        values,
        nodes: rows.map(([nodePath, rowValues]) => [nodePath, rowValues.map(intern)]),
    };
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

async function captureState(browser, url, outDir, state, options) {
    const viewport = state.viewport ?? DEFAULT_VIEWPORT;
    const storage = { ...FIXTURE_STORAGE, ...(state.storage ?? {}) };
    const context = await browser.newContext({
        viewport,
        deviceScaleFactor: 1,
        locale: 'ru-RU',
        // The mobile states emulate a phone's pointer, so `pointer: coarse` (the
        // rotation shield) and `hover: none` resolve the way they do on the device.
        hasTouch: Boolean(state.hasTouch),
        // Fixed zone: the dashboard prints session dates, and the reference must
        // not depend on the machine that captured it.
        timezoneId: 'UTC',
    });
    const pngPath = path.join(outDir, `${state.name}.png`);
    const jsonPath = path.join(outDir, `${state.name}.json`);
    const stylesPath = path.join(outDir, `${state.name}.styles.json`);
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

        // The mutation is injected only after the screenshot and the DOM snapshot,
        // so a sensitivity run keeps byte-identical pixel artifacts and only the
        // style diff turns red. The flag is refused for the committed tree in main().
        if (options.mutate) await page.addStyleTag({ content: MUTATION_CSS });

        const styles = {
            state: state.name,
            ...await page.evaluate(readStyles, {
                properties: STYLE_PROPERTIES,
                pseudoProperties: PSEUDO_PROPERTIES,
                skippedTags: SKIPPED_TAGS,
            }),
        };
        fs.writeFileSync(stylesPath, JSON.stringify(styles));
        return { state: state.name, ok: true };
    } catch (error) {
        if (fs.existsSync(pngPath)) fs.rmSync(pngPath);
        if (!(error instanceof StateCaptureError)) throw error;
        fs.writeFileSync(jsonPath, JSON.stringify({ state: state.name, error: error.message }, null, 2));
        fs.writeFileSync(stylesPath, JSON.stringify({ state: state.name, error: error.message }, null, 2));
        return { state: state.name, ok: false, error: error.message };
    } finally {
        await context.close();
    }
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    if (args.help || !args.url || !args.out) {
        console.log('usage: node scripts/audit/skin/capture.mjs --url <base-url> --out <dir> [--states all|idle,stats] [--mutate]');
        process.exitCode = args.help ? 0 : 1;
        return;
    }

    const states = resolveStates(args.states);
    const outDir = path.resolve(args.out);

    // The sensitivity flag must never rewrite the committed baseline: refuse every
    // destination inside `docs/research/skin` (including the git-ignored `cur`)
    // and point the caller at a scratch directory instead.
    if (args.mutate) {
        const relative = path.relative(COMMITTED_SKIN_DIR, outDir);
        if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
            throw new Error(`--mutate must not write under ${COMMITTED_SKIN_DIR}; use a scratch --out directory`);
        }
    }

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
            const result = await captureState(browser, args.url, outDir, state, { mutate: Boolean(args.mutate) });
            results.push(result);
            console.log(`${result.state}: ${result.ok ? 'captured' : result.error}`);
        }
    } finally {
        await browser.close();
    }

    const missing = results.filter((result) => !result.ok);
    console.log(`captured ${results.length - missing.length}/${results.length} states into ${outDir}`);
    if (args.mutate) console.log(`mutation on: ${MUTATION_CSS}`);
    if (missing.length > 0) {
        console.log(`missing selectors in: ${missing.map((result) => result.state).join(', ')}`);
    }
}

main().catch((error) => {
    console.error(`capture failed: ${error.message}`);
    process.exitCode = 1;
});
