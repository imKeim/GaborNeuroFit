/**
 * @file css-parity.mjs
 * @description Guards the layered stylesheet against silent drift. The legacy look
 * is a single file (`main@a77e82e:styles.css`) mechanically cut into 14 modules.
 * This gate proves the cut is byte-exact: the header of the root stylesheet plus
 * the modules in `@import` order must reconstruct the reference file, and no
 * component may carry a `<style>` block any more (scoped selectors outrank the
 * reference stylesheet and quietly undo the parity).
 *
 * Run:
 *   node scripts/audit/skin/css-parity.mjs
 *
 * Exit code 0 prints `CSS parity: 14 modules == a77e82e:styles.css (N bytes)`.
 * Exit code 1 prints the import count actually found, every `<style>` block left
 * under `src/ui`, and the first divergence (offset, line, both fragments).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REFERENCE_REVISION = 'a77e82e';
const REFERENCE_FILE = 'styles.css';
const EXPECTED_MODULES = 14;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SHEET = path.join(ROOT, 'styles.css');
const UI_DIR = path.join(ROOT, 'src/ui');
/** A whole manifest line: `@import '...';` (an optional `url(...)` is accepted). */
const IMPORT_LINE = /^\s*@import\s+(?:url\()?\s*['"]([^'"]+)['"]\s*\)?\s*;\s*$/;
const STYLE_BLOCK_PATTERN = /<style\b/gi;
const TEXT_EXTENSIONS = new Set(['.vue', '.ts', '.js', '.mjs', '.css', '.html']);

/** @description CRLF → LF and a single leading BOM are the only tolerated differences. */
function normalize(text) {
    return text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function readReference() {
    return execFileSync('git', ['show', `${REFERENCE_REVISION}:${REFERENCE_FILE}`], {
        cwd: ROOT,
        maxBuffer: 1 << 26,
        encoding: 'utf8',
    });
}

/** @description Every file under `src/ui` that still declares a `<style>` block. */
function findStyleBlocks(dir) {
    const found = [];
    const walk = (current) => {
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
            const full = path.join(current, entry.name);
            if (entry.isDirectory()) {
                walk(full);
                continue;
            }
            if (!TEXT_EXTENSIONS.has(path.extname(entry.name))) continue;
            const text = fs.readFileSync(full, 'utf8');
            STYLE_BLOCK_PATTERN.lastIndex = 0;
            let match;
            while ((match = STYLE_BLOCK_PATTERN.exec(text)) !== null) {
                const line = text.slice(0, match.index).split('\n').length;
                found.push(`${path.relative(ROOT, full).replace(/\\/g, '/')}:${line}`);
            }
        }
    };
    if (fs.existsSync(dir)) walk(dir);
    return found;
}

/** @description Readable first divergence: offset, 1-based line and both fragments. */
function describeDivergence(expected, actual) {
    const limit = Math.min(expected.length, actual.length);
    let offset = 0;
    while (offset < limit && expected.charCodeAt(offset) === actual.charCodeAt(offset)) offset += 1;
    const line = expected.slice(0, offset).split('\n').length;
    const from = Math.max(0, offset - 40);
    const fragment = (text) => JSON.stringify(text.slice(from, offset + 40));
    return [
        `first divergence at offset ${offset} (line ${line}):`,
        `  expected: ${fragment(expected)}`,
        `  actual:   ${fragment(actual)}`,
        `  lengths: expected ${expected.length}, actual ${actual.length}`,
    ].join('\n');
}

/**
 * @description Reads the root manifest: the reference header, then nothing but
 * `@import` statements. Blank lines are tolerated; any other line after the
 * header is a manifest violation (a rule appended to the manifest would never be
 * part of the audit otherwise).
 */
function readManifest(sheet) {
    const lines = sheet.split('\n');
    const imports = [];
    const problems = [];
    let headerEnd = -1;
    let offset = 0;

    lines.forEach((line, index) => {
        const statement = line.match(IMPORT_LINE);
        if (statement) {
            if (headerEnd < 0) headerEnd = offset;
            imports.push(statement[1]);
        } else if (line.trim() !== '' && headerEnd >= 0) {
            problems.push(`manifest: unexpected content after the imports at line ${index + 1}: ${JSON.stringify(line)}`);
        }
        offset += line.length + 1;
    });

    return { header: sheet.slice(0, headerEnd < 0 ? sheet.length : headerEnd), imports, problems };
}

function main() {
    const problems = [];
    const styleBlocks = findStyleBlocks(UI_DIR);

    const sheet = fs.readFileSync(SHEET, 'utf8');
    const { header, imports, problems: manifestProblems } = readManifest(sheet);
    problems.push(...manifestProblems);

    if (imports.length !== EXPECTED_MODULES) {
        problems.push(`imports: found ${imports.length} @import lines, expected ${EXPECTED_MODULES}`);
    }

    const modules = [];
    for (const specifier of imports) {
        const file = path.resolve(ROOT, specifier);
        if (!fs.existsSync(file)) {
            problems.push(`missing module: ${specifier}`);
            continue;
        }
        modules.push(fs.readFileSync(file, 'utf8'));
    }

    const expected = normalize(readReference());
    const actual = normalize(header + modules.join(''));

    if (styleBlocks.length > 0) {
        problems.push(`style blocks under src/ui (${styleBlocks.length}):\n${styleBlocks.map((entry) => `  ${entry}`).join('\n')}`);
    }

    if (expected !== actual && imports.length === EXPECTED_MODULES && modules.length === EXPECTED_MODULES) {
        problems.push(describeDivergence(expected, actual));
    }

    if (problems.length > 0) {
        console.error('CSS parity failed:');
        for (const problem of problems) console.error(`- ${problem}`);
        process.exitCode = 1;
        return;
    }

    console.log(`CSS parity: ${modules.length} modules == ${REFERENCE_REVISION}:${REFERENCE_FILE} (${Buffer.byteLength(expected, 'utf8')} bytes)`);
}

main();
