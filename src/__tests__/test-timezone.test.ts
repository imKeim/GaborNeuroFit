/**
 * @file test-timezone.test.ts
 * @description Guard for the pinned unit-test timezone in `vite.config.ts`.
 * Proves the pin is live inside the worker, so date/CSV cases stay deterministic.
 */

import { describe, it, expect } from 'vitest';

describe('test timezone', () => {
    it('is pinned to Asia/Vladivostok', () => {
        expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Vladivostok');
    });
});
