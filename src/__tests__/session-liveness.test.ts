/**
 * @file session-liveness.test.ts
 * @description Anti-softlock contract of the reactive shell. Every case starts or
 * interrupts a live block and then proves the user still has a way forward: a paused
 * block resumes, a sheet that paused the block gives it back, a completed block
 * resets, and the very next trial starts. A regression here is a frozen session.
 *
 * The render port is a no-op without an arena, so the machines run headless; the
 * browser clock is the only thing that needs faking.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { reduce } from '../core/fsm/machine';
import { gaborMachine, type GaborContext, type GaborState } from '../core/fsm/gabor.machine';
import { rdsMachine, type RdsContext, type RdsState } from '../core/fsm/rds.machine';
import { synopMachine, type SynopContext, type SynopState } from '../core/fsm/synop.machine';

const localStorageMock = (() => {
    let store: Record<string, string> = {};
    return {
        getItem: vi.fn((key: string) => store[key] || null),
        setItem: vi.fn((key: string, value: string) => {
            store[key] = value.toString();
        }),
        removeItem: vi.fn((key: string) => {
            delete store[key];
        }),
        clear: vi.fn(() => {
            store = {};
        }),
    };
})();

/** A live tree with no autonomous closing: the timer and the limits are off. */
const BASE = {
    version: 2,
    system: { mode: 'gabor', lang: 'en', muted: true, monoAudio: false },
    hardware: { anaglyph: true },
    gabor: { preset: 'occlusion', timerLimitMinutes: 0, autoAdvance: true, sessionLimit: 0 },
    rds: { autoAdvance: true, sessionLimit: 0 },
};

type SettingsOverrides = {
    mode?: 'gabor' | 'rds' | 'synoptophore';
    gabor?: Record<string, unknown>;
    rds?: Record<string, unknown>;
};

function settingsTree(overrides: SettingsOverrides = {}): Record<string, unknown> {
    const tree = structuredClone(BASE) as Record<string, unknown>;
    const system = tree.system as Record<string, unknown>;
    if (overrides.mode) system.mode = overrides.mode;
    if (overrides.gabor) Object.assign(tree.gabor as Record<string, unknown>, overrides.gabor);
    if (overrides.rds) Object.assign(tree.rds as Record<string, unknown>, overrides.rds);
    return tree;
}

async function boot(overrides: SettingsOverrides = {}) {
    vi.resetModules();
    localStorageMock.clear();
    localStorageMock.setItem('gnf.settings.v2', JSON.stringify(settingsTree(overrides)));

    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useSession } = await import('../app/useSession');
    return useSession();
}

type Facade = Awaited<ReturnType<typeof boot>>;

/** Gabor pre-cue + the level-1 adaptive exposure. */
const FLASH_MS = 180 + 240;
/** Feedback + auto-advance + the next pre-cue. */
const NEXT_TRIAL_MS = 300 + 900 + 180;

/**
 * Advances the fake clock until the machine has no timed phase of its own left.
 * Stops on a pause or a completion, which are states a timer cannot leave.
 */
function settle(session: Facade, budget = 12_000): void {
    for (let spent = 0; spent < budget; spent += 100) {
        vi.advanceTimersByTime(100);
        const snapshot = session.snapshot.value;
        if (snapshot.gate !== 'running') return;
        if (snapshot.mode === 'synoptophore') return;
        if (snapshot.phase === 'idle' || snapshot.phase === 'awaiting') return;
    }
}

function phase(session: Facade): string {
    return session.snapshot.value.phase;
}

function gate(session: Facade): string {
    return session.snapshot.value.gate;
}

/** Answered trials of the live block; the synoptophore keeps no counter. */
function total(session: Facade): number {
    const snapshot = session.snapshot.value;
    return snapshot.mode === 'synoptophore' ? 0 : snapshot.total;
}

describe('session liveness: an interruption never freezes the block', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('gives the waiting Gabor trial back when the sheet closes', async () => {
        const session = await boot();
        session.primary();
        settle(session);
        expect(phase(session)).toBe('awaiting');

        session.openOverlay('settings');
        expect(gate(session)).toBe('paused');
        session.closeOverlay();
        expect(gate(session)).toBe('running');

        // The answer was waiting for the sheet: it must still be accepted.
        expect(phase(session)).toBe('awaiting');
        session.answer('left');
        expect(total(session)).toBe(1);
    });

    it('gives the waiting stereogram back when the sheet closes', async () => {
        const session = await boot({ mode: 'rds' });
        session.primary();
        settle(session);
        expect(phase(session)).toBe('awaiting');

        session.openOverlay('stats');
        session.closeOverlay();
        expect(gate(session)).toBe('running');

        session.answer('right');
        expect(total(session)).toBe(1);
    });

    it('does not strand the auto-advance when the sheet opens during it', async () => {
        const session = await boot();
        session.primary();
        settle(session);
        session.answer('left');
        vi.advanceTimersByTime(320);
        expect(phase(session)).toBe('advancing');

        session.openOverlay('settings');
        expect(gate(session)).toBe('paused');
        session.closeOverlay();
        expect(gate(session)).toBe('running');

        settle(session);
        expect(phase(session)).toBe('awaiting');
    });

    it('keeps a manual pause through a sheet round trip and resumes', async () => {
        const session = await boot();
        session.primary();
        settle(session);
        session.togglePause();
        expect(gate(session)).toBe('paused');

        session.openOverlay('info');
        session.closeOverlay();
        expect(gate(session)).toBe('paused');

        session.togglePause();
        expect(gate(session)).toBe('running');
        session.answer('left');
        expect(total(session)).toBe(1);
    });

    it('keeps the pause the dashboard found and starts the next block', async () => {
        const session = await boot();
        session.primary();
        settle(session);
        session.answer('left');
        settle(session);
        session.togglePause();
        expect(gate(session)).toBe('paused');

        session.openOverlay('stats');
        session.resetSessionProgress();
        expect(total(session)).toBe(0);
        expect(phase(session)).toBe('idle');
        expect(gate(session)).toBe('paused');

        session.closeOverlay();
        expect(gate(session)).toBe('paused');
        session.togglePause();
        expect(gate(session)).toBe('running');

        session.primary();
        expect(phase(session)).toBe('cueing');
    });

    it('returns to a running block after a mode switch inside the open sheet', async () => {
        const session = await boot();
        session.openOverlay('settings');
        session.setMode('rds');
        expect(session.settings.value.system.mode).toBe('rds');

        session.closeOverlay();
        expect(gate(session)).toBe('running');
        session.primary();
        expect(phase(session)).toBe('cueing');
    });

    it('returns to the idle start screen after a mid-game mode switch', async () => {
        const session = await boot();
        session.primary();
        settle(session);
        expect(phase(session)).toBe('awaiting');

        session.openOverlay('settings');
        expect(gate(session)).toBe('paused');
        session.setMode('rds');
        // The open sheet shows only the new mode's idle frame; the old patch is gone.
        expect(phase(session)).toBe('idle');
        expect(total(session)).toBe(0);

        session.closeOverlay();
        expect(gate(session)).toBe('running');
        expect(session.snapshot.value.mode).toBe('rds');
        // Closing the sheet must not press Start on the patient's behalf.
        expect(phase(session)).toBe('idle');
        vi.advanceTimersByTime(1000);
        expect(phase(session)).toBe('idle');

        session.primary();
        expect(phase(session)).toBe('cueing');
        settle(session);
        expect(phase(session)).toBe('awaiting');
    });

    it('returns to the idle start screen after a mid-game Gabor protocol switch', async () => {
        const session = await boot({ gabor: { preset: 'occlusion', autoAdvance: false } });
        session.primary();
        settle(session);
        expect(phase(session)).toBe('awaiting');

        session.openOverlay('settings');
        session.updateSettings({
            ...session.settings.value,
            gabor: { ...session.settings.value.gabor, preset: 'flicker', static: true, flicker: true, fusionLock: true },
        });
        expect(phase(session)).toBe('idle');
        expect(gate(session)).toBe('paused');

        session.closeOverlay();
        expect(gate(session)).toBe('running');
        expect(phase(session)).toBe('idle');
        vi.advanceTimersByTime(1000);
        expect(phase(session)).toBe('idle');

        session.primary();
        expect(phase(session)).toBe('cueing');
        settle(session);
        expect(phase(session)).toBe('awaiting');
    });

    it('leaves the shell running after the calibration test closes with OK', async () => {
        const session = await boot();
        session.openOverlay('settings');
        session.toggleFusionTest();
        expect(session.fusionTestActive.value).toBe(true);
        expect(gate(session)).toBe('paused');

        session.closeOverlay();
        expect(session.fusionTestActive.value).toBe(false);
        expect(gate(session)).toBe('running');
        session.primary();
        expect(phase(session)).toBe('cueing');
    });

    it('leaves the shell paused after Escape leaves the calibration test', async () => {
        const session = await boot();
        session.openOverlay('settings');
        session.toggleFusionTest();

        // AppShell's Escape: the first press leaves the test and keeps the sheet.
        session.toggleFusionTest();
        expect(session.fusionTestActive.value).toBe(false);
        expect(session.overlay.value).toBe('settings');
        expect(gate(session)).toBe('paused');

        session.closeOverlay();
        expect(gate(session)).toBe('running');
        session.primary();
        expect(phase(session)).toBe('cueing');
    });
});

describe('session liveness: completion is never a trap', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('resets a block closed by the daily limit and starts the next trial', async () => {
        const session = await boot({ gabor: { sessionLimit: 1 } });
        session.primary();
        settle(session);
        session.answer('left');
        settle(session);

        expect(gate(session)).toBe('completed');
        expect(session.completionReason.value).toBe('limit');

        session.primary();
        expect(gate(session)).toBe('running');
        expect(phase(session)).toBe('idle');
        expect(session.completionReason.value).toBeNull();

        session.primary();
        expect(phase(session)).toBe('cueing');
    });

    it('resets a block the fatigue timer closed mid-trial and starts the next trial', async () => {
        const session = await boot({ gabor: { timerLimitMinutes: 1 } });
        session.toggleTimer();
        session.primary();
        settle(session);
        expect(phase(session)).toBe('awaiting');

        vi.advanceTimersByTime(60_000);
        expect(gate(session)).toBe('completed');
        expect(session.completionReason.value).toBe('timer');
        // The timer pauses the runtime, not the shell: no PAUSED watermark.
        expect(session.snapshot.value.paused).toBe(false);

        session.primary();
        expect(gate(session)).toBe('running');
        expect(phase(session)).toBe('idle');
        session.primary();
        expect(phase(session)).toBe('cueing');
    });

    /**
     * The dashboard reset is the one reset that preserves a pause it found, and the
     * fatigue timer is the one close that pauses the runtime without raising the
     * shell flag. A reset that only re-applied the flag left the runtime frozen
     * behind a fresh block: the next Start was swallowed and the button went dead.
     */
    it('keeps the block runnable when the dashboard resets after a timer close', async () => {
        const session = await boot({ gabor: { timerLimitMinutes: 1 } });
        session.toggleTimer();
        session.primary();
        settle(session);
        vi.advanceTimersByTime(60_000);
        expect(gate(session)).toBe('completed');

        session.resetSessionProgress();
        expect(gate(session)).toBe('running');
        expect(phase(session)).toBe('idle');

        session.primary();
        expect(phase(session)).toBe('cueing');
        settle(session);
        expect(phase(session)).toBe('awaiting');
    });

    it('completes the vergence pull when the target reaches the centre', async () => {
        const session = await boot({ mode: 'synoptophore' });
        session.primary();
        expect(phase(session)).toBe('aligning');

        session.moveTarget(3, 0);
        session.primary();
        expect(phase(session)).toBe('pulling');

        // Three 1 px steps at the default 2500 ms pull speed, then the completion.
        vi.advanceTimersByTime(3 * 2500 + 100);
        expect(gate(session)).toBe('completed');

        session.primary();
        expect(gate(session)).toBe('running');
        expect(phase(session)).toBe('idle');
        session.primary();
        expect(phase(session)).toBe('aligning');
    });

    it('completes a slipped pull through the primary button and resets', async () => {
        const session = await boot({ mode: 'synoptophore' });
        session.primary();
        session.moveTarget(6, 0);
        session.primary();
        expect(phase(session)).toBe('pulling');

        session.primary();
        expect(gate(session)).toBe('completed');
        session.primary();
        expect(phase(session)).toBe('idle');
    });

    /**
     * `docs/02-state-machines.md` used to say a pause attempt ends the pull as a slip.
     * The shell has the slip on the primary button and leaves pause unavailable there
     * (`docs/04-ui-map.md`); this pins the rule so the two documents cannot drift again.
     */
    it('keeps the pause unavailable during the pull and ends it as a slip', async () => {
        const session = await boot({ mode: 'synoptophore' });
        session.primary();
        session.moveTarget(6, 0);
        session.primary();
        expect(phase(session)).toBe('pulling');
        expect(session.hud.value.pause.disabled).toBe(true);

        session.togglePause();
        expect(gate(session)).toBe('running');
        expect(phase(session)).toBe('pulling');

        expect(session.hud.value.primary.labelKey).toBe('btnSynopBreak');
        session.primary();
        expect(gate(session)).toBe('completed');
    });

    it('never lets a Gabor trial outlive its own timers', async () => {
        const session = await boot({ gabor: { autoAdvance: false } });
        session.primary();
        vi.advanceTimersByTime(FLASH_MS);
        expect(phase(session)).toBe('awaiting');

        // No auto-advance: the machine rests on the answer and offers the next trial.
        expect(session.hud.value.primary.disabled).toBe(false);
        session.primary();
        expect(phase(session)).toBe('cueing');
        vi.advanceTimersByTime(NEXT_TRIAL_MS);
        expect(phase(session)).toBe('awaiting');
    });
});

describe('session liveness: no machine state is a dead end', () => {
    it('accepts ABORT from every state of all three machines', () => {
        const gaborStates: GaborState[] = ['idle', 'cueing', 'exposing', 'awaiting', 'feedback', 'advancing', 'completed'];
        const gaborContext: GaborContext = { flashMs: 200, static: false, autoAdvance: true, milestone: 'none' };
        for (const state of gaborStates) {
            expect(reduce(gaborMachine, state, 'ABORT', gaborContext).blocked, `gabor/${state}`).toBe(false);
        }

        const rdsStates: RdsState[] = ['idle', 'cueing', 'awaiting', 'feedback', 'advancing', 'completed'];
        const rdsContext: RdsContext = { autoAdvance: true, milestone: 'none' };
        for (const state of rdsStates) {
            expect(reduce(rdsMachine, state, 'ABORT', rdsContext).blocked, `rds/${state}`).toBe(false);
        }

        const synopStates: SynopState[] = ['idle', 'aligning', 'pulling', 'completed'];
        const synopContext: SynopContext = { distance: 10, pullSpeed: 2500 };
        for (const state of synopStates) {
            expect(reduce(synopMachine, state, 'ABORT', synopContext).blocked, `synop/${state}`).toBe(false);
        }
    });

    it('accepts RESET from every completed state', () => {
        const gabor = reduce(gaborMachine, 'completed', 'RESET', {
            flashMs: 200,
            static: false,
            autoAdvance: true,
            milestone: 'none',
        });
        expect(gabor.blocked).toBe(false);
        expect(gabor.state).toBe('idle');

        expect(reduce(rdsMachine, 'completed', 'RESET', { autoAdvance: true, milestone: 'none' }).state).toBe('idle');
        expect(reduce(synopMachine, 'completed', 'RESET', { distance: 10, pullSpeed: 2500 }).state).toBe('idle');
    });

    it('gives every live state at least one accepted event', () => {
        const gaborEvents = ['START', 'CUE_DONE', 'EXPOSURE_DONE', 'ANSWER', 'FEEDBACK_DONE', 'ADVANCE_DONE', 'RESET', 'ABORT'] as const;
        const gaborContext: GaborContext = { flashMs: 200, static: false, autoAdvance: true, milestone: 'none' };
        for (const state of ['idle', 'cueing', 'exposing', 'awaiting', 'feedback', 'advancing', 'completed'] as GaborState[]) {
            const accepted = gaborEvents.filter((event) => !reduce(gaborMachine, state, event, gaborContext).blocked);
            expect(accepted.length, `gabor/${state}`).toBeGreaterThan(0);
        }

        const rdsEvents = ['START', 'CUE_DONE', 'ANSWER', 'FEEDBACK_DONE', 'ADVANCE_DONE', 'RESET', 'ABORT'] as const;
        const rdsContext: RdsContext = { autoAdvance: true, milestone: 'none' };
        for (const state of ['idle', 'cueing', 'awaiting', 'feedback', 'advancing', 'completed'] as RdsState[]) {
            const accepted = rdsEvents.filter((event) => !reduce(rdsMachine, state, event, rdsContext).blocked);
            expect(accepted.length, `rds/${state}`).toBeGreaterThan(0);
        }

        const synopEvents = ['START', 'MOVE', 'LOCK', 'PULL_STEP', 'TARGET_REACHED', 'SLIP', 'RESET', 'ABORT'] as const;
        const synopContext: SynopContext = { distance: 10, pullSpeed: 2500 };
        for (const state of ['idle', 'aligning', 'pulling', 'completed'] as SynopState[]) {
            const accepted = synopEvents.filter((event) => !reduce(synopMachine, state, event, synopContext).blocked);
            expect(accepted.length, `synop/${state}`).toBeGreaterThan(0);
        }
    });
});
