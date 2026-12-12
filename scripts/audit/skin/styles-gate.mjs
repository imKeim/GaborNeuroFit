/**
 * @file styles-gate.mjs
 * @description Runs the computed-style gate as one command: capture the requested
 * states into a throwaway directory, diff them against the committed baseline with
 * `styles-diff.mjs`, and — only when that diff fails — recapture *the failing states
 * alone* and let the retry decide. Two retries by default.
 *
 * Why the retry exists: one independent capture of `awaiting` differed from the
 * baseline by 18 lines, every one of them exactly one LayoutUnit (1/64 px) on text
 * widths and the centred offsets derived from them, while ten sequential captures
 * of the same tree were clean. That is harness jitter in Chromium layout, not a CSS
 * change, and a false red in a token batch would send the implementer chasing a
 * ghost. The retry absorbs exactly that case.
 *
 * Why the retry is state-scoped: capturing all 16 states costs minutes, and the
 * jitter hits one state per capture. The diff summary already names the states that
 * differed (`<state>: <count>`), so the retry recaptures only those into a fresh
 * scratch directory and diffs each with `--only`. A clean scoped retry keeps the
 * first, flaky directory for forensics; a retry that still differs keeps both.
 *
 * What the retry does **not** do: it does not loosen the comparison. The diff is
 * still `styles-diff.mjs`, exact, no tolerance and no property whitelist; a real
 * style change fails every attempt and exits 1. A capture error (missing selector,
 * browser failure) exits 2 and is never retried into a pass.
 *
 * Run:
 *   npm run audit:styles
 *   node scripts/audit/skin/styles-gate.mjs --url http://127.0.0.1:5199/ --states idle
 *   node scripts/audit/skin/styles-gate.mjs --no-retry            # exact single pass
 *   node scripts/audit/skin/styles-gate.mjs --ref <dir> --states idle
 *
 * Exit codes: 0 clean (possibly after a clean scoped retry), 1 the deciding diff
 * failed, 2 harness error. `capture.mjs` and `styles-diff.mjs` are spawned unchanged.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { STATES, findState } from './states.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CAPTURE_SCRIPT = path.join(HERE, 'capture.mjs');
const DIFF_SCRIPT = path.join(HERE, 'styles-diff.mjs');

/** @description Exit-code vocabulary shared with the spawn helpers and the tests. */
export const EXIT = Object.freeze({ clean: 0, diff: 1, error: 2 });

const DEFAULT_URL = 'http://127.0.0.1:5199/';
const DEFAULT_REF = path.join('docs', 'research', 'skin', 'css-ref');
/** Two retries: the observed jitter occasionally needs a second scoped recapture. */
export const DEFAULT_RETRIES = 2;
const SCRATCH_PREFIX = 'gnf-styles-gate-';
/** Detail lines of the first, discarded capture repeated in the warning. */
const WARNING_DETAILS = 3;
const MAX_DIFF_BUFFER = 64 * 1024 * 1024;

const USAGE = [
    'usage: node scripts/audit/skin/styles-gate.mjs [--url <base-url>] [--ref <dir>]',
    '       [--states all|idle,stats] [--retries <n>] [--no-retry]',
].join('\n');

/**
 * @description Argument parser, exported so the tests can pin the defaults. A
 * failed diff recaptures only the states that differed; `--retries` caps how many
 * such scoped recaptures happen (0 with `--no-retry`).
 */
export function parseArgs(argv) {
    const parsed = { url: DEFAULT_URL, ref: DEFAULT_REF, states: 'all', retries: DEFAULT_RETRIES };
    for (let index = 0; index < argv.length; index++) {
        const flag = argv[index];
        if (flag === '--url' || flag === '--ref' || flag === '--states' || flag === '--retries') {
            const value = argv[++index];
            if (!value) throw new Error(`missing value for ${flag}`);
            parsed[flag.slice(2)] = value;
        } else if (flag === '--no-retry') {
            parsed.retries = 0;
        } else if (flag === '--help' || flag === '-h') {
            parsed.help = true;
        } else {
            throw new Error(`unknown argument: ${flag}`);
        }
    }
    parsed.retries = Number(parsed.retries);
    if (!Number.isInteger(parsed.retries) || parsed.retries < 0) {
        throw new Error('--retries must be a non-negative integer');
    }
    return parsed;
}

/**
 * @description Resolves `--states` to the state names the gate will capture and
 * diff, using the same registry and the same error text as `capture.mjs`.
 */
export function resolveStateNames(requested) {
    if (!requested || requested === 'all') return STATES.map((state) => state.name);
    const names = requested.split(',').map((name) => name.trim()).filter(Boolean);
    const unknown = names.filter((name) => !findState(name));
    if (unknown.length > 0) {
        throw new Error(`unknown state(s): ${unknown.join(', ')}. Known: ${STATES.map((state) => state.name).join(', ')}`);
    }
    return names;
}

/**
 * @description The whole retry policy as a pure decision table. `outcomes` is the
 * ordered list of attempt results: `'pass'`, `'fail'` or `'error'`.
 *
 * - first attempt clean          → 0, no warning;
 * - a later attempt clean        → 0, with a warning (the retry decides);
 * - every attempt failing        → 1 (a real change fails every run);
 * - any capture/harness error    → 2, wherever it appears in the list.
 *
 * An error is terminal: it is never retried into a pass, and the caller stops
 * attempting as soon as it sees one.
 */
export function decideGate(outcomes) {
    if (!Array.isArray(outcomes) || outcomes.length === 0) {
        throw new TypeError('decideGate needs at least one outcome');
    }
    for (const outcome of outcomes) {
        if (!['pass', 'fail', 'error'].includes(outcome)) throw new TypeError(`unknown outcome: ${outcome}`);
    }
    if (outcomes.includes('error')) {
        return { code: EXIT.error, warning: false, deciding: outcomes.indexOf('error'), reason: 'harness error' };
    }
    const passIndex = outcomes.indexOf('pass');
    if (passIndex >= 0) {
        return {
            code: EXIT.clean,
            warning: passIndex > 0,
            deciding: passIndex,
            reason: passIndex > 0 ? 'retry clean' : 'clean',
        };
    }
    return { code: EXIT.diff, warning: false, deciding: outcomes.length - 1, reason: 'every attempt differed' };
}

/**
 * @description Reads `styles-diff.mjs` output into the state counts and the detail
 * lines, so the warning can show what the discarded capture saw without printing
 * the whole block. Header lines (`ref:`, `cur:`, `states:`) and the summary are
 * not differences and are dropped.
 */
export function summariseDiff(stdout) {
    const counts = [];
    const details = [];
    for (const rawLine of String(stdout).split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        const count = /^([a-z][\w-]*): (\d+)$/i.exec(line);
        if (count) {
            if (count[1] !== 'states' && Number(count[2]) > 0) counts.push(`${count[1]}: ${count[2]}`);
            continue;
        }
        if (/ \/ .* \/ /.test(line)) details.push(line);
    }
    return { counts, details };
}

/**
 * @description State names from a failed diff summary, in the order the summary
 * printed them. `info: 18` and `confirm: 3` become `['info', 'confirm']`; a clean
 * summary yields an empty list. These names scope the retry: nothing else is
 * recaptured.
 */
export function failingStates(stdout) {
    return summariseDiff(stdout).counts.map((line) => line.slice(0, line.indexOf(': ')));
}

/**
 * @description Folds the per-state results of one capture into the attempt outcome
 * the decision table consumes: an error anywhere wins over a difference, and a
 * difference anywhere wins over a pass. A scoped retry is clean only when every
 * state it recaptured matches.
 */
export function aggregateStateOutcomes(outcomes) {
    if (!Array.isArray(outcomes) || outcomes.length === 0) {
        throw new TypeError('aggregateStateOutcomes needs at least one outcome');
    }
    for (const outcome of outcomes) {
        if (!['pass', 'fail', 'error'].includes(outcome)) throw new TypeError(`unknown outcome: ${outcome}`);
    }
    if (outcomes.includes('error')) return 'error';
    return outcomes.includes('fail') ? 'fail' : 'pass';
}

/**
 * @description A state whose capture wrote `{ error }` is a harness error (a
 * missing selector, a font that never settled), not a style difference: it must
 * exit 2 and must not be papered over by a retry.
 */
function findCaptureErrors(dir, stateNames) {
    const problems = [];
    for (const name of stateNames) {
        const file = path.join(dir, `${name}.styles.json`);
        if (!fs.existsSync(file)) {
            problems.push(`${name}: no computed-style capture`);
            continue;
        }
        try {
            const data = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (data.error) problems.push(`${name}: ${data.error}`);
        } catch (error) {
            problems.push(`${name}: unreadable capture (${error.message})`);
        }
    }
    return problems;
}

function runCapture(url, outDir, stateNames) {
    const result = spawnSync(
        process.execPath,
        [CAPTURE_SCRIPT, '--url', url, '--out', outDir, '--states', stateNames.join(',')],
        { stdio: 'inherit' },
    );
    if (result.error) return `capture could not start: ${result.error.message}`;
    if (result.status !== 0) return `capture exited with code ${result.status}`;
    return null;
}

/** @description `styles-diff.mjs` exit code → outcome word. */
function diffOutcome(status) {
    if (status === 0) return 'pass';
    if (status === 2) return 'error';
    return 'fail';
}

/**
 * @description Runs the unchanged `styles-diff.mjs` once per requested state with
 * `--only`, so `--states idle` really compares only `idle` instead of inheriting
 * "missing state" rows for the fourteen baselines it did not capture. Returns the
 * per-state outcomes and their aggregate.
 */
function runDiff(refDir, curDir, stateNames) {
    const blocks = [];
    const outcomes = [];
    for (const state of stateNames) {
        const result = spawnSync(
            process.execPath,
            [DIFF_SCRIPT, '--ref', refDir, '--cur', curDir, '--only', state],
            { encoding: 'utf8', maxBuffer: MAX_DIFF_BUFFER },
        );
        if (result.error) throw new Error(`styles diff could not start: ${result.error.message}`);
        if (result.status === null) throw new Error(`styles diff for "${state}" was killed`);
        const body = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
            .split(/\r?\n/)
            .filter((line) => !/^(ref|cur|states): /.test(line))
            .join('\n')
            .trim();
        if (body) blocks.push(body);
        outcomes.push(diffOutcome(result.status));
    }
    return { outcome: aggregateStateOutcomes(outcomes), output: blocks.join('\n') };
}

/**
 * @description One capture + diff attempt in a fresh scratch directory, over
 * `stateNames` only. The first attempt passes every requested state; a retry
 * passes just the states the previous diff named.
 */
function runAttempt({ url, refDir, stateNames }) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), SCRATCH_PREFIX));
    console.log(`[styles-gate] capture ${stateNames.length} state(s) into ${dir}`);
    const captureError = runCapture(url, dir, stateNames);
    if (captureError) return { dir, states: stateNames, outcome: 'error', detail: captureError, output: '' };

    const captureProblems = findCaptureErrors(dir, stateNames);
    if (captureProblems.length > 0) {
        return { dir, states: stateNames, outcome: 'error', detail: captureProblems.join('; '), output: '' };
    }

    const diff = runDiff(refDir, dir, stateNames);
    if (diff.outcome === 'error') {
        return { dir, states: stateNames, outcome: 'error', detail: 'the computed-style diff itself failed', output: diff.output };
    }
    return { dir, states: stateNames, outcome: diff.outcome, detail: '', output: diff.output };
}

function printFlakeWarning(firstRun) {
    const { counts, details } = summariseDiff(firstRun.output);
    const flaked = failingStates(firstRun.output);
    const flakedLabel = flaked.length > 0 ? flaked.join(', ') : 'differing states';
    console.log(`[styles-gate] WARNING: the first capture differed from the reference (${flakedLabel}); a state-scoped retry was clean.`);
    console.log(`[styles-gate] first capture: ${counts.length > 0 ? counts.join(', ') : 'differences reported'}`);
    for (const line of details.slice(0, WARNING_DETAILS)) console.log(`[styles-gate]   ${line}`);
    if (details.length > WARNING_DETAILS) {
        console.log(`[styles-gate]   … ${details.length - WARNING_DETAILS} more not shown`);
    }
    console.log('[styles-gate] this was harness noise, not a CSS change: the diff itself is exact. Exit 0.');
    console.log(`[styles-gate] the flaky capture is kept for forensics: ${firstRun.dir}`);
}

function printKeptScratch(runs) {
    console.log('[styles-gate] scratch directories kept for inspection:');
    for (const run of runs) console.log(`[styles-gate]   ${run.dir} (${run.states.join(', ')})`);
}

function main() {
    let args;
    try {
        args = parseArgs(process.argv.slice(2));
    } catch (error) {
        console.error(`[styles-gate] ${error.message}`);
        console.error(USAGE);
        process.exitCode = EXIT.error;
        return;
    }
    if (args.help) {
        console.log(USAGE);
        return;
    }

    let stateNames;
    try {
        stateNames = resolveStateNames(args.states);
    } catch (error) {
        console.error(`[styles-gate] ${error.message}`);
        process.exitCode = EXIT.error;
        return;
    }

    const refDir = path.resolve(args.ref);
    if (!fs.existsSync(refDir)) {
        console.error(`[styles-gate] reference directory not found: ${refDir}`);
        process.exitCode = EXIT.error;
        return;
    }

    const attempts = 1 + args.retries;
    const runs = [];
    let captureNames = stateNames;
    for (let index = 0; index < attempts; index++) {
        if (index > 0) {
            console.log(`[styles-gate] retry ${index}/${args.retries}: recapturing only ${captureNames.join(', ')}`);
        }
        const run = runAttempt({ url: args.url, refDir, stateNames: captureNames });
        runs.push(run);
        if (run.outcome !== 'fail') break;
        if (index + 1 >= attempts) break;
        const flaked = failingStates(run.output);
        if (flaked.length > 0) captureNames = flaked;
        console.log(`[styles-gate] ${flaked.length > 0 ? flaked.join(', ') : 'the capture'} differed; the scoped retry decides.`);
    }

    const decision = decideGate(runs.map((run) => run.outcome));

    if (decision.code === EXIT.clean) {
        if (decision.warning) {
            printFlakeWarning(runs[0]);
            for (const run of runs.slice(1)) fs.rmSync(run.dir, { recursive: true, force: true });
        } else {
            console.log(`[styles-gate] clean: ${stateNames.length} state(s) match ${refDir}`);
            for (const run of runs) fs.rmSync(run.dir, { recursive: true, force: true });
        }
        process.exitCode = EXIT.clean;
        return;
    }

    const deciding = runs[runs.length - 1];
    if (deciding.output) console.error(deciding.output);
    if (decision.code === EXIT.diff) {
        console.error(`[styles-gate] FAILED: the deciding capture differs from ${refDir}; the diff is exact.`);
    } else {
        console.error(`[styles-gate] ERROR: ${deciding.detail || 'harness error'}. Capture errors are never retried into a pass.`);
    }
    printKeptScratch(runs);
    process.exitCode = decision.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main();
}
