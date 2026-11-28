/**
 * @file machine.ts
 * @description Minimal typed finite-state machine: a transition table plus a pure
 * reducer. No timers, no DOM, no framework. The table is exhaustive by type, so a
 * missing state is a compile error rather than a runtime surprise.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU GPL v3
 */

import type { Effect } from './effects';

export interface Transition<S extends string, C> {
    readonly to: S;
    readonly guard?: (context: C) => boolean;
    readonly effects?: (context: C) => readonly Effect[];
}

export interface MachineDef<S extends string, E extends string, C> {
    readonly initial: S;
    readonly states: Record<S, Partial<Record<E, Transition<S, C>>>>;
}

export interface ReduceResult<S extends string> {
    readonly state: S;
    readonly effects: readonly Effect[];
    /** True when the event was not accepted; the state is unchanged. */
    readonly blocked: boolean;
}

/** Identity helper that preserves literal types at the call site. */
export function createMachine<S extends string, E extends string, C>(definition: MachineDef<S, E, C>): MachineDef<S, E, C> {
    return definition;
}

/**
 * Applies one event to the machine.
 *
 * @returns the next state, the effects to execute, and whether the event was blocked.
 */
export function reduce<S extends string, E extends string, C>(
    machine: MachineDef<S, E, C>,
    state: S,
    event: E,
    context: C
): ReduceResult<S> {
    const transition = machine.states[state]?.[event];

    if (!transition) {
        return { state, effects: [], blocked: true };
    }

    if (transition.guard && !transition.guard(context)) {
        return { state, effects: [], blocked: true };
    }

    return {
        state: transition.to,
        effects: transition.effects ? transition.effects(context) : [],
        blocked: false,
    };
}

