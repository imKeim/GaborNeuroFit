/**
 * @file machine.test.ts
 * @description Contract tests for the typed reducer: illegal events are blocked,
 * guards are honoured and effects are returned in declaration order.
 */

import { describe, it, expect } from 'vitest';
import { createMachine, reduce } from '../core/fsm/machine';
import type { Effect } from '../core/fsm/effects';

type State = 'idle' | 'running' | 'done';
type Event = 'START' | 'FINISH' | 'ANSWER';
interface Context {
    canStart: boolean;
}

const machine = createMachine<State, Event, Context>({
    initial: 'idle',
    states: {
        idle: {
            START: {
                to: 'running',
                guard: (ctx) => ctx.canStart,
                effects: () => [
                    { type: 'play', cue: 'cue' },
                    { type: 'schedule', delayMs: 180, event: 'FINISH' },
                ],
            },
        },
        running: {
            ANSWER: { to: 'running', effects: () => [] },
            FINISH: { to: 'done', effects: () => [{ type: 'persistSession' }] },
        },
        done: {},
    },
});

const allowed: Context = { canStart: true };

describe('typed FSM reducer', () => {
    it('moves through a declared transition and returns effects in order', () => {
        const result = reduce(machine, 'idle', 'START', allowed);

        expect(result.state).toBe('running');
        expect(result.blocked).toBe(false);
        expect(result.effects.map((effect) => effect.type)).toEqual(['play', 'schedule']);
    });

    it('blocks transitions that are not present in the table', () => {
        const result = reduce(machine, 'idle', 'ANSWER', allowed);

        expect(result.blocked).toBe(true);
        expect(result.state).toBe('idle');
        expect(result.effects).toEqual([]);
    });

    it('blocks a guarded transition and keeps the state', () => {
        const result = reduce(machine, 'idle', 'START', { canStart: false });

        expect(result.blocked).toBe(true);
        expect(result.state).toBe('idle');
    });

    it('allows a declared self-transition', () => {
        const result = reduce(machine, 'running', 'ANSWER', allowed);
        expect([result.state, result.blocked]).toEqual(['running', false]);
    });

    it('returns a fresh effects array per call', () => {
        const first = reduce(machine, 'running', 'FINISH', allowed);
        const second = reduce(machine, 'running', 'FINISH', allowed);

        expect(first.effects).not.toBe(second.effects);
        expect(second.effects as Effect[]).toEqual([{ type: 'persistSession' }]);
    });

    it('exposes the declared initial state', () => {
        expect(machine.initial).toBe('idle');
    });
});

describe('ordered transition alternatives', () => {
    type S = 'a' | 'b' | 'c';
    type E = 'GO';
    const alternatives = createMachine<S, E, { tag: 'x' | 'y' | 'z' }>({
        initial: 'a',
        states: {
            a: {
                GO: [
                    { to: 'b', guard: (ctx) => ctx.tag === 'x', effects: () => [{ type: 'announce', key: 'x' }] },
                    { to: 'c', guard: (ctx) => ctx.tag === 'y' },
                ],
            },
            b: {},
            c: {},
        },
    });

    it('picks the first transition whose guard passes', () => {
        expect(reduce(alternatives, 'a', 'GO', { tag: 'x' }).state).toBe('b');
        expect(reduce(alternatives, 'a', 'GO', { tag: 'y' }).state).toBe('c');
    });

    it('blocks when no alternative accepts the event', () => {
        const result = reduce(alternatives, 'a', 'GO', { tag: 'z' });
        expect([result.state, result.blocked]).toEqual(['a', true]);
    });
});
