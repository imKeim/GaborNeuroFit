/**
 * @file styles-gate.test.mjs
 * @description Decision table of the computed-style gate retry. The wrapper itself
 * needs a warm dev server and a two-minute capture, so the policy is a pure
 * function and this test pins every branch the brief cares about: a clean first
 * run, a clean retry after a flaky first capture, a real change failing both runs,
 * and a capture error that must never be retried into a pass.
 */
import { describe, expect, it } from 'vitest';
import { resolveStateNames, decideGate, summariseDiff } from './styles-gate.mjs';

describe('decideGate', () => {
    it('passes a clean first run without a warning', () => {
        expect(decideGate(['pass'])).toMatchObject({ code: 0, warning: false, deciding: 0 });
    });

    it('passes a clean retry after a flaky first capture, with a warning', () => {
        expect(decideGate(['fail', 'pass'])).toMatchObject({ code: 0, warning: true, deciding: 1 });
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
    });

    it('rejects an empty or unknown outcome list', () => {
        expect(() => decideGate([])).toThrow(TypeError);
        expect(() => decideGate(['flaky'])).toThrow(TypeError);
        expect(() => decideGate(['fail', 'flaky'])).toThrow(TypeError);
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
