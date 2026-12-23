/**
 * @file app-version.test.ts
 * @description The author card version is injected from `package.json`; the
 * build-time constant must follow the package version instead of a second copy.
 */

import { describe, it, expect } from 'vitest';
import packageJson from '../../package.json';

describe('app version injection', () => {
    it('matches the version in package.json', () => {
        expect(__APP_VERSION__).toBe(packageJson.version);
    });
});
