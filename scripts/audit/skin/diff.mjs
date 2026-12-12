/**
 * @file diff.mjs
 * @description Compares two capture directories produced by capture.mjs: the
 * structural DOM snapshot and the screenshots, state by state. Prints one line
 * per discrepancy as `state / node-path / what changed` and exits with code 1
 * when anything differs.
 *
 * Run:
 *   node scripts/audit/skin/diff.mjs --ref docs/research/skin/ref --cur docs/research/skin/cur
 *   node scripts/audit/skin/diff.mjs --ref ... --cur ... --scope "#app-wrapper"
 *   node scripts/audit/skin/diff.mjs --ref ... --cur ... --only-dom
 *   node scripts/audit/skin/diff.mjs --ref ... --cur ... --only-pixels --threshold 0.1
 *
 * DOM rules: nodes are matched positionally, so the path stays readable; a node
 * is tag + `#id` + `[n]` (only for id-less siblings sharing a tag). Classes are
 * compared as sets, `data-*` attributes key by key, text and inline style are
 * ignored by construction. `<script>` is not interface and is never compared:
 * the reference build loads Twemoji from a CDN, the current one bundles it.
 * `--scope` compares a single subtree (default: whole body, the Task 9 gate).
 *
 * State rules: only states captured on both sides are compared, so a task can
 * shoot the few screens it owns without inheriting "missing state" noise. In a
 * scoped run (`--scope`) a state present on one side is a note; in a full run it is
 * a failure, because the whole-body acceptance must not silently skip a screen.
 *
 * Pixel rules: raw RGBA via sharp, any channel difference counts, canvas
 * rectangles (recorded by capture.mjs) are excluded, and a state passes when the
 * share of differing pixels stays within the threshold (0.1 % by default).
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const DEFAULT_THRESHOLD_PERCENT = 0.1;
/**
 * Per-channel tolerance, measured, not guessed.
 *
 * Floor measurement: four full reference captures compared pairwise with
 * `--tolerance 0 --threshold 0`. Exactly 10 pixels of 973916 differ (0.001 %),
 * always the same place: two rows (y=825..826) at the four rounded corners of the
 * two side buttons in the `awaiting` state (x≈497..500 and 779..782). The rounded
 * edge sits on a fractional layout position and Chromium alternates between two
 * rasterisations of it; the maximum channel delta is 11.
 *
 * A real UI regression is not this shape: a moved, resized or recoloured element
 * shifts whole edges by tens of levels over hundreds of pixels, and the 0.1 %
 * budget already allows 974 pixels. So 11 hides antialiasing only, while a
 * visible change of any size still exceeds both the tolerance and the budget.
 * Raise it only with a fresh measured floor; `--tolerance 0` shows the raw diff.
 */
const DEFAULT_TOLERANCE = 11;

function parseArgs(argv) {
    const parsed = { threshold: DEFAULT_THRESHOLD_PERCENT, tolerance: DEFAULT_TOLERANCE, mode: 'both' };
    let onlyDom = false;
    let onlyPixels = false;
    for (let index = 0; index < argv.length; index++) {
        const flag = argv[index];
        if (flag === '--ref' || flag === '--cur' || flag === '--threshold' || flag === '--tolerance' || flag === '--scope') {
            const value = argv[++index];
            if (!value) throw new Error(`missing value for ${flag}`);
            parsed[flag.slice(2)] = value;
        } else if (flag === '--only-dom') {
            onlyDom = true;
        } else if (flag === '--only-pixels') {
            onlyPixels = true;
        } else if (flag === '--help' || flag === '-h') {
            parsed.help = true;
        } else {
            throw new Error(`unknown argument: ${flag}`);
        }
    }
    if (onlyDom && onlyPixels) throw new Error('--only-dom and --only-pixels are mutually exclusive');
    if (onlyDom) parsed.mode = 'dom';
    if (onlyPixels) parsed.mode = 'pixels';
    if (parsed.scope) parsed.scope = parsed.scope.replace(/^#/, '');
    parsed.threshold = Number(parsed.threshold);
    if (!Number.isFinite(parsed.threshold) || parsed.threshold < 0) {
        throw new Error('--threshold must be a non-negative number of percent');
    }
    parsed.tolerance = Number(parsed.tolerance);
    if (!Number.isInteger(parsed.tolerance) || parsed.tolerance < 0 || parsed.tolerance > 255) {
        throw new Error('--tolerance must be an integer between 0 and 255');
    }
    return parsed;
}

function listStates(dir) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
        // `<state>.styles.json` is the computed-style artifact of the semantic gate;
        // its stem contains a dot and it is not a screenshot/DOM capture.
        .filter((file) => file.endsWith('.json') && !file.endsWith('.styles.json'))
        .map((file) => file.slice(0, -'.json'.length));
}

function readResult(dir, state) {
    const file = path.join(dir, `${state}.json`);
    if (!fs.existsSync(file)) return { missing: true };
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        return { invalid: error.message };
    }
}

/** @description Readable, position-stable segment for every child of a node. */
function childSegments(children) {
    const tagCounts = new Map();
    for (const child of children) tagCounts.set(child.tag, (tagCounts.get(child.tag) ?? 0) + 1);
    const seen = new Map();
    return children.map((child) => {
        const index = (seen.get(child.tag) ?? 0) + 1;
        seen.set(child.tag, index);
        let segment = child.tag;
        if (child.id) segment += `#${child.id}`;
        else if ((tagCounts.get(child.tag) ?? 0) > 1) segment += `[${index}]`;
        return segment;
    });
}

const quote = (value) => (value === null || value === undefined ? '—' : `"${value}"`);
const formatPath = (segments) => segments.join(' > ');

/** @description `<script>` is not interface: the reference loads Twemoji from a CDN. */
const isInterface = (node) => node.tag !== 'script';

/** @description Depth-first lookup of a subtree by id, for `--scope`. */
function findScope(node, id) {
    if ((node.id ?? null) === id) return node;
    for (const child of node.children ?? []) {
        const found = findScope(child, id);
        if (found) return found;
    }
    return null;
}

function compareNode(refNode, curNode, nodePath, discrepancies) {
    if (refNode.tag !== curNode.tag) {
        discrepancies.push({ path: formatPath(nodePath), message: `tag: ref ${quote(refNode.tag)} → cur ${quote(curNode.tag)}` });
        return;
    }

    if ((refNode.id ?? null) !== (curNode.id ?? null)) {
        discrepancies.push({ path: formatPath(nodePath), message: `id: ref ${quote(refNode.id)} → cur ${quote(curNode.id)}` });
    }

    const refClasses = new Set(refNode.class ?? []);
    const curClasses = new Set(curNode.class ?? []);
    const missingClasses = [...refClasses].filter((name) => !curClasses.has(name));
    const extraClasses = [...curClasses].filter((name) => !refClasses.has(name));
    if (missingClasses.length > 0 || extraClasses.length > 0) {
        discrepancies.push({
            path: formatPath(nodePath),
            message: `class: missing ${missingClasses.map(quote).join(', ') || '—'}; extra ${extraClasses.map(quote).join(', ') || '—'}`,
        });
    }

    const refData = refNode.data ?? {};
    const curData = curNode.data ?? {};
    const dataKeys = [...new Set([...Object.keys(refData), ...Object.keys(curData)])].sort();
    for (const key of dataKeys) {
        if (!(key in curData)) {
            discrepancies.push({ path: formatPath(nodePath), message: `data-${key}: missing in cur (ref ${quote(refData[key])})` });
        } else if (!(key in refData)) {
            discrepancies.push({ path: formatPath(nodePath), message: `data-${key}: unexpected in cur (cur ${quote(curData[key])})` });
        } else if (refData[key] !== curData[key]) {
            discrepancies.push({ path: formatPath(nodePath), message: `data-${key}: ref ${quote(refData[key])} → cur ${quote(curData[key])}` });
        }
    }

    const refChildren = (refNode.children ?? []).filter(isInterface);
    const curChildren = (curNode.children ?? []).filter(isInterface);
    const refSegments = childSegments(refChildren);
    const curSegments = childSegments(curChildren);
    const total = Math.max(refChildren.length, curChildren.length);
    for (let index = 0; index < total; index++) {
        const refChild = refChildren[index];
        const curChild = curChildren[index];
        if (!curChild) {
            discrepancies.push({
                path: formatPath([...nodePath, refSegments[index]]),
                message: 'node: missing in cur',
            });
        } else if (!refChild) {
            discrepancies.push({
                path: formatPath([...nodePath, curSegments[index]]),
                message: 'node: unexpected in cur',
            });
        } else {
            compareNode(refChild, curChild, [...nodePath, refSegments[index]], discrepancies);
        }
    }
}

function compareDom(refResult, curResult, discrepancies, scope) {
    const refTree = refResult.tree;
    const curTree = curResult.tree;
    if (!refTree || !curTree) {
        discrepancies.push({ path: '-', message: 'dom: snapshot missing from one side' });
        return;
    }
    if (scope) {
        const refRoot = findScope(refTree, scope);
        const curRoot = findScope(curTree, scope);
        if (!refRoot || !curRoot) {
            discrepancies.push({
                path: `#${scope}`,
                message: `scope: not found (${[!refRoot ? 'ref' : '', !curRoot ? 'cur' : ''].filter(Boolean).join(' and ')})`,
            });
            return;
        }
        compareNode(refRoot, curRoot, [refRoot.tag + `#${refRoot.id}`], discrepancies);
        return;
    }
    compareNode(refTree, curTree, [refTree.tag + (refTree.id ? `#${refTree.id}` : '')], discrepancies);
}

/** @description Per-row intervals covered by any mask rectangle, sorted and merged. */
function maskedIntervalsForRow(rects, y, width) {
    const intervals = [];
    for (const rect of rects) {
        if (y < rect.y || y >= rect.y + rect.height) continue;
        const from = Math.max(0, rect.x);
        const to = Math.min(width, rect.x + rect.width);
        if (to > from) intervals.push([from, to]);
    }
    intervals.sort((left, right) => left[0] - right[0]);
    const merged = [];
    for (const interval of intervals) {
        const last = merged[merged.length - 1];
        if (last && interval[0] <= last[1]) last[1] = Math.max(last[1], interval[1]);
        else merged.push([...interval]);
    }
    return merged;
}

async function comparePixels(refPng, curPng, masks, thresholdPercent, tolerance, discrepancies) {
    if (!fs.existsSync(refPng) || !fs.existsSync(curPng)) {
        discrepancies.push({ path: '-', message: `pixels: screenshot missing (${!fs.existsSync(refPng) ? 'ref' : 'cur'})` });
        return;
    }

    const ref = await sharp(refPng).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const cur = await sharp(curPng).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (ref.info.width !== cur.info.width || ref.info.height !== cur.info.height) {
        discrepancies.push({
            path: '-',
            message: `pixels: size mismatch (ref ${ref.info.width}x${ref.info.height}, cur ${cur.info.width}x${cur.info.height})`,
        });
        return;
    }

    const { width, height } = ref.info;
    const refChannels = ref.info.channels;
    const curChannels = cur.info.channels;

    let total = 0;
    let differing = 0;
    let maxDelta = 0;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y++) {
        const intervals = maskedIntervalsForRow(masks, y, width);
        let intervalIndex = 0;
        for (let x = 0; x < width; x++) {
            while (intervalIndex < intervals.length && x >= intervals[intervalIndex][1]) intervalIndex++;
            if (intervalIndex < intervals.length && x >= intervals[intervalIndex][0]) continue;
            total++;
            const refOffset = (y * width + x) * refChannels;
            const curOffset = (y * width + x) * curChannels;
            let pixelDelta = 0;
            for (let channel = 0; channel < 3; channel++) {
                pixelDelta = Math.max(pixelDelta, Math.abs(ref.data[refOffset + channel] - cur.data[curOffset + channel]));
            }
            maxDelta = Math.max(maxDelta, pixelDelta);
            if (pixelDelta > tolerance) {
                differing++;
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
            }
        }
    }

    const percent = total > 0 ? (differing / total) * 100 : 0;
    if (percent > thresholdPercent) {
        const box = differing > 0 ? `, bbox ${minX},${minY} ${maxX - minX + 1}x${maxY - minY + 1}` : '';
        discrepancies.push({
            path: '-',
            message: `pixels: ${differing} of ${total} differ above ${tolerance} (${percent.toFixed(3)}% > ${thresholdPercent}%), max delta ${maxDelta}${box}`,
        });
    }
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    if (args.help || !args.ref || !args.cur) {
        console.log('usage: node scripts/audit/skin/diff.mjs --ref <dir> --cur <dir> [--scope "#app-wrapper"] [--only-dom|--only-pixels] [--threshold 0.1] [--tolerance 11]');
        process.exitCode = args.help ? 0 : 2;
        return;
    }

    const refDir = path.resolve(args.ref);
    const curDir = path.resolve(args.cur);
    if (!fs.existsSync(refDir)) throw new Error(`reference directory not found: ${refDir}`);
    if (!fs.existsSync(curDir)) throw new Error(`current directory not found: ${curDir}`);

    const refStates = listStates(refDir);
    const curStates = listStates(curDir);
    const states = refStates.filter((state) => curStates.includes(state)).sort();
    const missing = [
        ...refStates.filter((state) => !curStates.includes(state)).map((state) => ({ state, side: 'ref' })),
        ...curStates.filter((state) => !refStates.includes(state)).map((state) => ({ state, side: 'cur' })),
    ];
    const skipped = missing.map(({ state, side }) => `${state} (${side} only)`);
    if (states.length === 0) throw new Error('no state was captured in both directories');
    const lines = [];
    // R17: a full run compares the whole body, so a screen captured on one side is a
    // missing gate, not a note. A scoped run keeps the old per-task behaviour.
    if (missing.length > 0 && !args.scope) {
        for (const { state, side } of missing) {
            lines.push(`${state} / - / state: captured on one side only (${side})`);
        }
    }
    const report = (state, discrepancy) => lines.push(`${state} / ${discrepancy.path} / ${discrepancy.message}`);

    for (const state of states) {
        const refResult = readResult(refDir, state);
        const curResult = readResult(curDir, state);
        if (refResult.invalid || curResult.invalid) {
            report(state, { path: '-', message: `json: invalid capture (${refResult.invalid ? 'ref' : 'cur'})` });
            continue;
        }
        if (refResult.error || curResult.error) {
            const refError = refResult.error ? `ref: ${refResult.error}` : '';
            const curError = curResult.error ? `cur: ${curResult.error}` : '';
            report(state, { path: '-', message: `capture: ${[refError, curError].filter(Boolean).join('; ')}` });
            continue;
        }

        const discrepancies = [];
        if (args.mode !== 'pixels') compareDom(refResult, curResult, discrepancies, args.scope);
        if (args.mode !== 'dom') {
            const masks = [...(refResult.masks ?? []), ...(curResult.masks ?? [])];
            await comparePixels(path.join(refDir, `${state}.png`), path.join(curDir, `${state}.png`), masks, args.threshold, args.tolerance, discrepancies);
        }
        for (const discrepancy of discrepancies) report(state, discrepancy);
    }

    console.log(`ref: ${refDir}`);
    console.log(`cur: ${curDir}`);
    console.log(`states: ${states.length}${args.scope ? ` (scope #${args.scope})` : ''}`);
    if (skipped.length > 0 && args.scope) console.log(`note: not compared (captured on one side): ${skipped.join(', ')}`);
    for (const line of lines) console.log(line);

    if (lines.length === 0) {
        console.log('расхождений нет');
        process.exitCode = 0;
    } else {
        console.log(`расхождений: ${lines.length}`);
        process.exitCode = 1;
    }
}

main().catch((error) => {
    console.error(`diff failed: ${error.message}`);
    process.exitCode = 2;
});
