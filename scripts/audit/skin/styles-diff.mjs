/**
 * @file styles-diff.mjs
 * @description Compares two computed-style capture directories produced by
 * capture.mjs (`<state>.styles.json`) and prints one line per difference as
 * `state / path / property / expected / actual`. Exact string comparison, no
 * ignore list: the semantic gate either matches the committed baseline or fails.
 *
 * Run:
 *   node scripts/audit/skin/styles-diff.mjs --ref docs/research/skin/css-ref --cur docs/research/skin/cur
 *   node scripts/audit/skin/styles-diff.mjs --ref ... --cur ... --only idle
 *   node scripts/audit/skin/styles-diff.mjs --ref ... --cur ... --max 200
 *
 * Rules:
 * - The property indexes (`properties`, `pseudoProperties`) must match between
 *   the two sides. A changed index is a diff of its own: silently comparing
 *   shifted columns would hide a real style change and invent others.
 * - Node identity is the positional path used by `diff.mjs`, plus `::before` /
 *   `::after` for the generated boxes.
 * - A state captured on one side only is a failure, so the gate cannot silently
 *   skip a screen (same rule as the pixel/DOM diff).
 * - Values are the resolved computed values, never custom-property names (D4).
 *   `--max` limits the number of detail lines; `0` prints all of them.
 */
import fs from 'node:fs';
import path from 'node:path';

const SUFFIX = '.styles.json';
const DEFAULT_MAX_DETAILS = 60;
const PSEUDO_SUFFIXES = ['::before', '::after'];

function parseArgs(argv) {
    const parsed = { max: DEFAULT_MAX_DETAILS };
    for (let index = 0; index < argv.length; index++) {
        const flag = argv[index];
        if (flag === '--ref' || flag === '--cur' || flag === '--only' || flag === '--max') {
            const value = argv[++index];
            if (!value) throw new Error(`missing value for ${flag}`);
            parsed[flag.slice(2)] = value;
        } else if (flag === '--help' || flag === '-h') {
            parsed.help = true;
        } else {
            throw new Error(`unknown argument: ${flag}`);
        }
    }
    parsed.max = Number(parsed.max);
    if (!Number.isInteger(parsed.max) || parsed.max < 0) {
        throw new Error('--max must be a non-negative integer');
    }
    return parsed;
}

/** @description States captured in a directory, in file-name order. */
function listStates(dir) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
        .filter((file) => file.endsWith(SUFFIX))
        .map((file) => file.slice(0, -SUFFIX.length));
}

function readStyles(dir, state) {
    const file = path.join(dir, `${state}${SUFFIX}`);
    try {
        return { data: JSON.parse(fs.readFileSync(file, 'utf8')) };
    } catch (error) {
        return { error: error.message };
    }
}

const quote = (value) => (value === undefined ? '—' : JSON.stringify(value));

/** @description Index list that applies to a row: pseudo rows carry their own subset. */
function propertiesFor(nodePath, header) {
    return PSEUDO_SUFFIXES.some((suffix) => nodePath.endsWith(suffix))
        ? header.pseudoProperties
        : header.properties;
}

/** @description Path → decoded value list, in capture order. */
function decodeNodes(data, discrepancies, state) {
    const map = new Map();
    for (const row of data.nodes ?? []) {
        if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' || !Array.isArray(row[1])) {
            discrepancies.push({ state, path: '-', property: 'node', expected: 'row', actual: 'invalid shape' });
            continue;
        }
        const [nodePath, indexes] = row;
        if (map.has(nodePath)) {
            discrepancies.push({ state, path: nodePath, property: 'node', expected: 'unique path', actual: 'duplicate path' });
            continue;
        }
        const values = indexes.map((index) => data.values?.[index]);
        map.set(nodePath, values);
    }
    return map;
}

function compareState(state, refData, curData, report) {
    if (!Array.isArray(refData.properties) || !Array.isArray(refData.pseudoProperties)
        || !Array.isArray(refData.nodes) || !Array.isArray(refData.values)
        || !Array.isArray(curData.properties) || !Array.isArray(curData.pseudoProperties)
        || !Array.isArray(curData.nodes) || !Array.isArray(curData.values)) {
        report(state, '-', 'format', 'properties/pseudoProperties/values/nodes', 'missing');
        return;
    }

    const headerKeys = ['properties', 'pseudoProperties'];
    for (const key of headerKeys) {
        const expected = JSON.stringify(refData[key] ?? null);
        const actual = JSON.stringify(curData[key] ?? null);
        if (expected !== actual) {
            report(state, '-', key, expected, actual);
            return;
        }
    }

    const discrepancies = [];
    const refNodes = decodeNodes(refData, discrepancies, state);
    const curNodes = decodeNodes(curData, discrepancies, state);

    for (const [nodePath, values] of refNodes) {
        const other = curNodes.get(nodePath);
        if (other === undefined) {
            report(state, nodePath, 'presence', 'present', 'missing');
            continue;
        }
        const names = propertiesFor(nodePath, refData);
        if (values.length !== names.length || other.length !== names.length) {
            report(state, nodePath, 'shape', `${values.length} values`, `${other.length} values`);
            continue;
        }
        for (let index = 0; index < names.length; index++) {
            if (values[index] !== other[index]) {
                report(state, nodePath, names[index], values[index], other[index]);
            }
        }
    }
    for (const nodePath of curNodes.keys()) {
        if (!refNodes.has(nodePath)) report(state, nodePath, 'presence', 'missing', 'present');
    }

    for (const discrepancy of discrepancies) {
        report(discrepancy.state, discrepancy.path, discrepancy.property, discrepancy.expected, discrepancy.actual);
    }
}

function main() {
    const args = parseArgs(process.argv.slice(2));
    if (args.help || !args.ref || !args.cur) {
        console.log('usage: node scripts/audit/skin/styles-diff.mjs --ref <dir> --cur <dir> [--only <state>] [--max 60]');
        process.exitCode = args.help ? 0 : 2;
        return;
    }

    const refDir = path.resolve(args.ref);
    const curDir = path.resolve(args.cur);
    if (!fs.existsSync(refDir)) throw new Error(`reference directory not found: ${refDir}`);
    if (!fs.existsSync(curDir)) throw new Error(`current directory not found: ${curDir}`);

    const refStates = new Set(listStates(refDir));
    const curStates = new Set(listStates(curDir));
    const allStates = [...new Set([...refStates, ...curStates])].sort();
    if (args.only) {
        if (!refStates.has(args.only) && !curStates.has(args.only)) {
            throw new Error(`state "${args.only}" was not captured in either directory`);
        }
    }
    const states = args.only ? [args.only] : allStates;
    if (states.length === 0) throw new Error('no computed-style capture found in either directory');

    /** @type {{ state: string, path: string, property: string, expected: string, actual: string }[]} */
    const details = [];
    const counts = new Map();
    const report = (state, nodePath, property, expected, actual) => {
        details.push({ state, path: nodePath, property, expected: quote(expected), actual: quote(actual) });
        counts.set(state, (counts.get(state) ?? 0) + 1);
    };

    for (const state of states) {
        if (!refStates.has(state) || !curStates.has(state)) {
            const side = !refStates.has(state) ? 'ref' : 'cur';
            report(state, '-', 'state', 'captured', `missing (${side})`);
            continue;
        }
        const refResult = readStyles(refDir, state);
        const curResult = readStyles(curDir, state);
        if (refResult.error || curResult.error) {
            const side = refResult.error ? 'ref' : 'cur';
            report(state, '-', 'capture', 'valid json', `invalid (${side})`);
            continue;
        }
        if (refResult.data.error || curResult.data.error) {
            const refError = refResult.data.error ? `ref: ${refResult.data.error}` : '';
            const curError = curResult.data.error ? `cur: ${curResult.data.error}` : '';
            report(state, '-', 'capture', 'captured', [refError, curError].filter(Boolean).join('; '));
            continue;
        }
        compareState(state, refResult.data, curResult.data, report);
    }

    console.log(`ref: ${refDir}`);
    console.log(`cur: ${curDir}`);
    console.log(`states: ${states.length}${args.only ? ` (only ${args.only})` : ''}`);
    for (const state of states) {
        console.log(`${state}: ${counts.get(state) ?? 0}`);
    }

    if (details.length === 0) {
        console.log('расхождений нет');
        process.exitCode = 0;
        return;
    }

    const limit = args.max === 0 ? details.length : Math.min(args.max, details.length);
    for (const detail of details.slice(0, limit)) {
        console.log(`${detail.state} / ${detail.path} / ${detail.property} / ${detail.expected} / ${detail.actual}`);
    }
    if (limit < details.length) {
        console.log(`… ${details.length - limit} more differences not shown (--max 0 prints all)`);
    }
    console.log(`расхождений: ${details.length}`);
    process.exitCode = 1;
}

try {
    main();
} catch (error) {
    console.error(`styles diff failed: ${error.message}`);
    process.exitCode = 2;
}
