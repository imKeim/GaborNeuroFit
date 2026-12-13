/**
 * @file clock.browser.adapter.ts
 * @description Browser implementation of the clock contract.
 */

import type { ClockPort } from '../ports/clock.port';

export const browserClock: ClockPort = {
    now: () => Date.now(),
    setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs) as unknown as number,
    clearTimeout: (id) => globalThis.clearTimeout(id),
};
