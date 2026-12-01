/**
 * @file session-gate.test.ts
 * @description The whole lifecycle contract in one table: two raw flags collapse into
 * one gate (`completed` dominates `paused`) and every gate has exactly one primary
 * intent plus the capability row the shell reads.
 */

import { describe, it, expect } from 'vitest';
import {
    SESSION_CAPABILITIES,
    sessionGate,
    type SessionCapabilities,
    type SessionGate,
} from '../core/session/session-gate';

/** The capability table is a contract, not a suggestion: pin it verbatim. */
const EXPECTED: Readonly<Record<SessionGate, SessionCapabilities>> = {
    running: { primary: 'proceed', answer: true, target: true, drag: true },
    paused: { primary: 'resume', answer: false, target: false, drag: false },
    completed: { primary: 'reset', answer: false, target: false, drag: false },
};

describe('session gate', () => {
    it('maps every flag combination to one gate', () => {
        expect(sessionGate({ completed: false, paused: false })).toBe('running');
        expect(sessionGate({ completed: false, paused: true })).toBe('paused');
        expect(sessionGate({ completed: true, paused: false })).toBe('completed');
    });

    it('lets completed dominate paused', () => {
        expect(sessionGate({ completed: true, paused: true })).toBe('completed');
    });

    it('has one capability row per gate', () => {
        expect(Object.keys(SESSION_CAPABILITIES).sort()).toEqual(Object.keys(EXPECTED).sort());
        expect(SESSION_CAPABILITIES).toEqual(EXPECTED);
    });

    it('gives every gate exactly one primary intent', () => {
        const intents = Object.values(SESSION_CAPABILITIES).map((row) => row.primary);
        expect(intents).toEqual(['proceed', 'resume', 'reset']);
        expect(new Set(intents).size).toBe(intents.length);
    });

    it('refuses answers, target moves and drag whenever the gate is not running', () => {
        for (const gate of ['paused', 'completed'] as const) {
            expect(SESSION_CAPABILITIES[gate]).toMatchObject({ answer: false, target: false, drag: false });
        }
        expect(SESSION_CAPABILITIES.running).toMatchObject({ answer: true, target: true, drag: true });
    });
});
