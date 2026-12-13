/**
 * @file session-liveness-fuzz.test.ts
 * @description Deterministic random walk over the legal UI actions of the shell,
 * on a fake clock. It is the wide net behind the hand-written matrix in
 * `session-liveness.test.ts`: every sequence must end in a state the user can leave
 * (a waiting trial, an idle block, a pause with a resume, a completion with a reset,
 * or a sheet that closes). The seed is fixed, so a failure is reproducible.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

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

const BASE = {
    version: 2,
    system: { mode: 'gabor', lang: 'en', muted: true, monoAudio: false },
    hardware: { anaglyph: true },
    gabor: { preset: 'occlusion', timerLimitMinutes: 0, autoAdvance: true, sessionLimit: 0 },
    rds: { autoAdvance: true, sessionLimit: 0 },
};

async function boot(settings: unknown) {
    vi.resetModules();
    localStorageMock.clear();
    localStorageMock.setItem('gnf.settings.v2', JSON.stringify(settings));

    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useSession } = await import('../app/useSession');
    return useSession();
}

type Facade = Awaited<ReturnType<typeof boot>>;

/** Advances until the machine has no timed phase of its own left. */
function settle(session: Facade, budget = 12_000): void {
    for (let spent = 0; spent < budget; spent += 100) {
        vi.advanceTimersByTime(100);
        const snapshot = session.snapshot.value;
        if (snapshot.gate !== 'running') return;
        if (snapshot.mode === 'synoptophore') return;
        if (snapshot.phase === 'idle' || snapshot.phase === 'awaiting') return;
    }
}

function frozen(session: Facade, log: string[]): string | null {
    const snapshot = session.snapshot.value;

    if (snapshot.gate === 'running' && snapshot.mode !== 'synoptophore') {
        if (['cueing', 'exposing', 'feedback', 'advancing'].includes(snapshot.phase)) {
            return `timed phase '${snapshot.phase}' outlived its timer`;
        }
    }
    if (
        snapshot.gate === 'running' &&
        session.overlay.value === null &&
        session.dialog.value === null &&
        snapshot.phase === 'idle' &&
        session.hud.value.primary.disabled
    ) {
        return 'idle block with the primary disabled and no overlays';
    }

    // Use the escape hatches instead of trusting the flags.
    if (snapshot.gate === 'paused' && session.overlay.value === null && session.dialog.value === null) {
        log.push('probe:resume');
        session.togglePause();
        if (session.snapshot.value.gate !== 'running') return 'manual pause has no resume';
    }
    if (session.overlay.value !== null) {
        log.push('probe:closeOverlay');
        session.closeOverlay();
        if (session.overlay.value !== null) return 'overlay cannot be closed';
    }
    if (session.snapshot.value.gate === 'completed' && session.dialog.value === null) {
        log.push('probe:reset');
        session.primary();
        if (session.snapshot.value.gate === 'completed') return 'completed block does not reset';
    }
    return null;
}

describe('session liveness: random legal walk', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('always ends in a state the user can leave', { timeout: 120_000 }, async () => {
        let seed = 20261214;
        const rand = (): number => {
            seed = (seed * 1103515245 + 12345) % 2147483648;
            return seed / 2147483648;
        };
        const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];

        for (let run = 0; run < 60; run += 1) {
            const settings = structuredClone(BASE) as Record<string, unknown>;
            const gabor = settings.gabor as Record<string, unknown>;
            gabor.autoAdvance = rand() > 0.5;
            gabor.static = rand() > 0.75;
            gabor.flicker = rand() > 0.9;
            (settings.rds as Record<string, unknown>).autoAdvance = rand() > 0.5;

            const session = await boot(settings);
            const log: string[] = [];

            for (let step = 0; step < 20; step += 1) {
                const snapshot = session.snapshot.value;
                const hud = session.hud.value;
                const actions: Array<{ name: string; run: () => void }> = [];

                if (session.dialog.value) {
                    actions.push({ name: 'dialog:yes', run: () => session.resolveDialog(true) });
                    actions.push({ name: 'dialog:no', run: () => session.resolveDialog(false) });
                } else if (session.overlay.value) {
                    const overlay = session.overlay.value;
                    actions.push({ name: 'closeOverlay', run: () => session.closeOverlay() });
                    if (overlay === 'settings') {
                        if (session.fusionTestActive.value) {
                            actions.push({ name: 'fusion:off', run: () => session.toggleFusionTest() });
                        } else {
                            for (const target of ['gabor', 'rds', 'synoptophore'] as const) {
                                actions.push({ name: `setMode:${target}`, run: () => session.setMode(target) });
                            }
                            actions.push({ name: 'fusion:on', run: () => session.toggleFusionTest() });
                        }
                    }
                    if (overlay === 'stats') {
                        actions.push({ name: 'resetProgress', run: () => session.resetSessionProgress() });
                    }
                } else {
                    if (!hud.primary.disabled) actions.push({ name: 'primary', run: () => session.primary() });
                    // The global Space binding reaches `primary()` even when the button is greyed.
                    actions.push({ name: 'space', run: () => session.primary() });
                    if (snapshot.gate === 'running') {
                        actions.push({ name: 'left', run: () => session.answer('left') });
                        actions.push({ name: 'right', run: () => session.answer('right') });
                    }
                    if (!hud.pause.disabled) actions.push({ name: 'pause', run: () => session.togglePause() });
                    for (const panel of ['info', 'stats', 'settings'] as const) {
                        if (!hud[panel].disabled) actions.push({ name: `open:${panel}`, run: () => session.openOverlay(panel) });
                    }
                    if (snapshot.mode === 'synoptophore' && snapshot.phase === 'aligning') {
                        actions.push({ name: 'resetTarget', run: () => session.resetTarget() });
                        actions.push({ name: 'move', run: () => session.moveTarget(3, 0) });
                    }
                }

                const action = pick(actions);
                log.push(`${action.name} @${snapshot.mode}/${snapshot.phase}/${snapshot.gate}/${session.overlay.value ?? '-'}`);
                try {
                    action.run();
                } catch (error) {
                    throw new Error(`action threw: ${(error as Error).message}\n${log.join('\n')}`);
                }

                if (rand() > 0.55) vi.advanceTimersByTime(Math.floor(rand() * 900));
                settle(session);
                const reason = frozen(session, log);
                if (reason) {
                    throw new Error(`${reason}\n${log.join('\n')}`);
                }
            }
        }

        expect(true).toBe(true);
    });
});
