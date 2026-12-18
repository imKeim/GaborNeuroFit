/**
 * @file styles-no-important.test.ts
 * @description Cascade guard: the shipped stylesheet modules must not use
 * `!important`. Specificity, source order and tokens are the only cascade tools;
 * this test makes the owner's no-`!important` blocker fail `npm test`.
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const STYLES_DIR = 'src/ui/styles';

function offenders(): string[] {
    const files = readdirSync(STYLES_DIR).filter((entry) => entry.endsWith('.css')).sort();
    return files.flatMap((file) =>
        readFileSync(join(STYLES_DIR, file), 'utf8')
            .split(/\r?\n/)
            .flatMap((line, index) =>
                /!\s*important/i.test(line) ? [`${file}:${index + 1}: ${line.trim()}`] : []
            )
    );
}

describe('stylesheet cascade', () => {
    it('keeps every CSS module free of !important', () => {
        expect(offenders()).toEqual([]);
    });
});
