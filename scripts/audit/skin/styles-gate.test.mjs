/**
 * @file styles-gate.test.mjs
 * @description Decision table of the computed-style gate retry. The wrapper itself
 * needs a warm dev server and a two-minute capture, so the policy is pure and this
 * test pins every branch the brief cares about: a clean first run, a clean retry
 * after a flaky first capture, a real change failing every run, a scoped retry with
 * mixed per-state results, and a capture error that must never be retried into a
 * pass. It also pins the state parsing that scopes the retry and the default count.
 */
import { describe, expect, it } from 'vitest';
import {
    DEFAULT_RETRIES,
    aggregateStateOutcomes,
    decideGate,
    failingStates,
    parseArgs,
    resolveStateNames,
    summariseDiff,
} from './styles-gate.mjs';

describe('parseArgs', () => {
    it('defaults to two retries and lets --no-retry drop to one exact pass', () => {
        expect(DEFAULT_RETRIES).toBe(2);
        expect(parseArgs([]).retries).toBe(2);
        expect(parseArgs(['--no-retry']).retries).toBe(0);
        expect(parseArgs(['--retries', '3']).retries).toBe(3);
    });
});

describe('decideGate', () => {
    it('passes a clean first run without a warning', () => {
        expect(decideGate(['pass'])).toMatchObject({ code: 0, warning: false, deciding: 0 });
    });

    it('passes a clean retry after a flaky first capture, with a warning', () => {
        expect(decideGate(['fail', 'pass'])).toMatchObject({ code: 0, warning: true, deciding: 1 });
    });

    it('passes when the second scoped retry finally matches', () => {
        expect(decideGate(['fail', 'fail', 'pass'])).toMatchObject({ code: 0, warning: true, deciding: 2 });
    });

    it('fails when the deciding retry also differs', () => {
        expect(decideGate(['fail', 'fail'])).toMatchObject({ code: 1, warning: false, deciding: 1 });
    });

    it('fails a single pass without a retry', () => {
        expect(decideGate(['fail'])).toMatchObject({ code: 1, warning: false });
    });

    it('never turns a capture error into a pass', () => {
        expect(decideGate(['error'])).toMatchObject({ code: 2, warning: false });
        expect(decideGate(['error', 'pass'])).toMatchObject({ code: 2 });
        expect(decideGate(['fail', 'error'])).toMatchObject({ code: 2, deciding: 1 });
        expect(decideGate(['pass', 'error'])).toMatchObject({ code: 2 });
    });

    it('rejects an empty or unknown outcome list', () => {
        expect(() => decideGate([])).toThrow(TypeError);
        expect(() => decideGate(['flaky'])).toThrow(TypeError);
        expect(() => decideGate(['fail', 'flaky'])).toThrow(TypeError);
    });
});

describe('failingStates', () => {
    it('names only the states with a non-zero count, in summary order', () => {
        const stdout = [
            'ref: C:\\work\\css-ref',
            'cur: C:\\Temp\\gnf-styles-gate-abc123',
            'states: 16',
            'alert: 0',
            'idle: 0',
            'info: 18',
            'confirm: 3',
            'settings-gabor: 1',
            'info / body > div#app > main / width / "100.98438px" / "101px"',
            'расхождений: 22',
        ].join('\n');

        expect(failingStates(stdout)).toEqual(['info', 'confirm', 'settings-gabor']);
    });

    it('returns nothing for a clean summary', () => {
        expect(failingStates('states: 1\nidle: 0\nрасхождений нет')).toEqual([]);
    });
});

describe('aggregateStateOutcomes', () => {
    it('passes only when every recaptured state matches', () => {
        expect(aggregateStateOutcomes(['pass', 'pass'])).toBe('pass');
    });

    it('fails a mixed scoped retry that still has one differing state', () => {
        expect(aggregateStateOutcomes(['pass', 'fail', 'pass'])).toBe('fail');
    });

    it('lets an error decide over any difference', () => {
        expect(aggregateStateOutcomes(['fail', 'error'])).toBe('error');
        expect(aggregateStateOutcomes(['error', 'pass'])).toBe('error');
    });

    it('rejects an empty or unknown list', () => {
        expect(() => aggregateStateOutcomes([])).toThrow(TypeError);
        expect(() => aggregateStateOutcomes(['flaky'])).toThrow(TypeError);
    });
});

describe('scoped retry aggregation', () => {
    it('[fail A, pass A] passes with a warning', () => {
        const first = 'info: 18\nidle: 0';
        const retryStates = failingStates(first);
        expect(retryStates).toEqual(['info']);

        const retry = aggregateStateOutcomes(retryStates.map(() => 'pass'));
        expect(decideGate(['fail', retry])).toMatchObject({ code: 0, warning: true, deciding: 1 });
    });

    it('[fail A, fail A] stays red', () => {
        const retry = aggregateStateOutcomes(['fail']);
        expect(decideGate(['fail', retry])).toMatchObject({ code: 1, warning: false, deciding: 1 });
    });

    it('scopes to every named state when several differ', () => {
        const retryStates = failingStates('info: 18\nconfirm: 3\nidle: 0');
        expect(retryStates).toEqual(['info', 'confirm']);

        const retry = aggregateStateOutcomes(['pass', 'fail']);
        expect(retry).toBe('fail');
        expect(decideGate(['fail', retry])).toMatchObject({ code: 1 });
    });
});

describe('summariseDiff', () => {
    it('keeps non-zero state counts and detail lines, drops the harness headers', () => {
        const stdout = [
            'ref: C:\\work\\css-ref',
            'cur: C:\\Temp\\gnf-styles-gate-abc123',
            'states: 16 (only awaiting)',
            'awaiting: 18',
            'idle: 0',
            'awaiting / body > div#app > main / width / "100.98438px" / "101px"',
            'расхождений: 18',
        ].join('\n');

        expect(summariseDiff(stdout)).toEqual({
            counts: ['awaiting: 18'],
            details: ['awaiting / body > div#app > main / width / "100.98438px" / "101px"'],
        });
    });

    it('reports counts only when every state matched', () => {
        expect(summariseDiff('states: 1\nidle: 0\nрасхождений нет')).toEqual({ counts: [], details: [] });
    });
});

describe('resolveStateNames', () => {
    it('expands "all" to the 16 reference states', () => {
        expect(resolveStateNames('all')).toHaveLength(16);
    });

    it('keeps an explicit list in order and rejects an unknown state', () => {
        expect(resolveStateNames(' settings-gabor, idle ')).toEqual(['settings-gabor', 'idle']);
        expect(() => resolveStateNames('idle,nope')).toThrow(/unknown state/);
    });
});
