/**
 * @file core-boundaries.test.ts
 * @description Architectural guard. The pure core must stay independent from the
 * browser, the framework and every outer layer. This test fails the build as soon
 * as a shortcut import or a direct browser call leaks into `src/core`.
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const CORE_DIR = 'src/core';

/** Direct browser or storage access is never allowed inside the core. */
const FORBIDDEN_TOKENS = [
    'document.',
    'window.',
    'localStorage',
    'sessionStorage',
    'AudioContext',
    'getContext(',
    'requestAnimationFrame(',
];

/** Framework and outer-layer imports are never allowed inside the core. */
const FORBIDDEN_IMPORTS = [
    /from\s+['"]vue['"]/,
    /from\s+['"]pinia['"]/,
    /from\s+['"]@vue\//,
    /from\s+['"]\.\.\/(ui|app|adapters|engine|components|store)\//,
];

function collectTypeScriptFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) return collectTypeScriptFiles(path);
        return path.endsWith('.ts') ? [path] : [];
    });
}

/** Clinical prose mentions browsers; only executable code matters for the guard. */
function stripComments(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

describe('core boundaries', () => {
    const files = collectTypeScriptFiles(CORE_DIR);

    it('contains at least the domain modules', () => {
        expect(files.length).toBeGreaterThan(0);
    });

    it('never touches browser or storage APIs', () => {
        const violations = files.flatMap((file) => {
            const source = stripComments(readFileSync(file, 'utf8'));
            return FORBIDDEN_TOKENS.filter((token) => source.includes(token)).map((token) => `${file}: ${token}`);
        });
        expect(violations).toEqual([]);
    });

    it('never imports Vue, Pinia or an outer layer', () => {
        const violations = files.flatMap((file) => {
            const source = stripComments(readFileSync(file, 'utf8'));
            return FORBIDDEN_IMPORTS.filter((pattern) => pattern.test(source)).map((pattern) => `${file}: ${pattern}`);
        });
        expect(violations).toEqual([]);
    });
});

