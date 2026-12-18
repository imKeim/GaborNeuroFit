/**
 * @file machine.ts
 * @description Minimal typed finite-state machine: a transition table plus a pure
 * reducer. No timers, no DOM, no framework. The table is exhaustive by type, so a
 * missing state is a compile error rather than a runtime surprise.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { Effect } from './effects';

export interface Transition<S extends string, C> {
    readonly to: S;
    readonly guard?: (context: C) => boolean;
    readonly effects?: (context: C) => readonly Effect[];
}

export interface MachineDef<S extends string, E extends string, C> {
    readonly initial: S;
    /**
     * Per state and event: one transition, or an ordered list of alternatives whose
     * first matching guard wins. This is how one event can lead to different states
     * (completion, auto-advance, quiet return) without inventing new event names.
     */
    readonly states: Record<S, Partial<Record<E, Transition<S, C> | readonly Transition<S, C>[]>>>;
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
    const entry = machine.states[state]?.[event];

    if (!entry) {
        return { state, effects: [], blocked: true };
    }

    const alternatives: readonly Transition<S, C>[] = Array.isArray(entry) ? entry : [entry as Transition<S, C>];
    const transition = alternatives.find((candidate) => !candidate.guard || candidate.guard(context));

    if (!transition) {
        return { state, effects: [], blocked: true };
    }

    return {
        state: transition.to,
        effects: transition.effects ? transition.effects(context) : [],
        blocked: false,
    };
}

