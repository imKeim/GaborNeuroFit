/**
 * @file session-repaint.test.ts
 * @description The arena has to be derived again after every settings write, and
 * only there: `main:src/controller/settings.ts` called `onSyncCallback()` after each
 * input, which is what made the calibration sliders live. A mode swap is the one
 * write that must not paint — the frame selected mid-transition belongs to the mode
 * that is being left, and `setMode` paints the new one once the swap has landed.
 *
 * The render port is driven through a recording canvas, so these are real paints,
 * not calls into a mock of the decision.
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

const SETTINGS = {
    version: 2,
    system: { mode: 'gabor' as string, lang: 'en' as string, muted: true, monoAudio: false },
    hardware: { anaglyph: true },
    gabor: { preset: 'occlusion' as string, timerLimitMinutes: 0 },
};

type LogEntry =
    | { kind: 'call'; method: string; args: unknown[] }
    | { kind: 'set'; prop: string; value: unknown };

/**
 * 2D context stand-in: every method is a recorded no-op and every property write is
 * logged, so a test can read the paint order (which letter was drawn, in what
 * colour) instead of trusting a spy on the decision function.
 */
function recordingContext(): { ctx: CanvasRenderingContext2D; log: LogEntry[] } {
    const log: LogEntry[] = [];
    const target: Record<string, unknown> = {};
    const ctx = new Proxy(target, {
        get(object, prop) {
            if (typeof prop === 'symbol') return undefined;
            if (prop in object) return object[prop];
            const method = (...args: unknown[]): void => {
                log.push({ kind: 'call', method: prop, args });
            };
            object[prop] = method;
            return method;
        },
        set(object, prop, value) {
            if (typeof prop !== 'symbol') log.push({ kind: 'set', prop, value });
            object[prop as string] = value;
            return true;
        },
    });
    return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

function fakeCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; log: LogEntry[] } {
    const { ctx, log } = recordingContext();
    const canvas = {
        width: 256,
        height: 256,
        // The idle frame probes WebGL first and falls back to 2D.
        getContext: (kind: string) => (kind === '2d' ? ctx : null),
        getBoundingClientRect: () => ({ width: 256, height: 256, top: 0, left: 0, right: 256, bottom: 256, x: 0, y: 0 }),
    };
    return { canvas: canvas as unknown as HTMLCanvasElement, ctx, log };
}

async function boot(settings: Record<string, unknown> = SETTINGS) {
    vi.resetModules();
    localStorageMock.clear();
    localStorageMock.setItem('gnf.settings.v2', JSON.stringify(settings));

    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useSession } = await import('../app/useSession');
    const session = useSession();

    const gabor = fakeCanvas();
    const overlay = fakeCanvas();
    session.attachArena({ gabor: gabor.canvas, overlay: overlay.canvas, overlayCtx: overlay.ctx });
    return { session, gabor, overlay };
}

type Facade = Awaited<ReturnType<typeof boot>>['session'];

/** Calls that actually put ink on a canvas (property writes are not paints). */
function paints(log: LogEntry[]): string[] {
    return log.filter((entry): entry is Extract<LogEntry, { kind: 'call' }> => entry.kind === 'call').map((entry) => entry.method);
}

/** Text drawn with the `fillStyle` that was active at that moment. */
function letterPaints(log: LogEntry[]): { text: string; fillStyle: string | undefined }[] {
    const drawn: { text: string; fillStyle: string | undefined }[] = [];
    let fillStyle: string | undefined;
    for (const entry of log) {
        if (entry.kind === 'set' && entry.prop === 'fillStyle') fillStyle = String(entry.value);
        if (entry.kind === 'call' && entry.method === 'fillText') drawn.push({ text: String(entry.args[0]), fillStyle });
    }
    return drawn;
}

function calibratorWrite(session: Facade, channel: 'r' | 'g' | 'b', value: number): void {
    const current = session.settings.value;
    session.updateSettings({
        ...current,
        hardware: { ...current.hardware, calibrators: { ...current.hardware.calibrators, [channel]: value } },
    });
}

describe('session facade: the arena follows a settings write', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', localStorageMock);
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('repaints the L/R card when a calibrator is written', async () => {
        const { session, overlay } = await boot();
        session.toggleFusionTest();
        expect(session.fusionTestActive.value).toBe(true);

        // The card is up: the L target is the full red channel.
        expect(letterPaints(overlay.log).map((paint) => paint.fillStyle)).toContain('rgb(255, 127, 127)');

        overlay.log.length = 0;
        calibratorWrite(session, 'r', 200);

        // Without reopening the test: the same frame, painted again with the new ink.
        const card = letterPaints(overlay.log);
        expect(card.map((paint) => paint.text)).toEqual(['L', 'R']);
        expect(card[0].fillStyle).toBe('rgb(200, 127, 127)');
    });

    it('clears the outgoing Gabor canvas when entering RDS and paints only the new idle once', async () => {
        const { session, gabor } = await boot();
        expect(session.mode.value).toBe('gabor');

        gabor.log.length = 0;
        session.setMode('rds');
        // The settings write inside `setMode` does not repaint the outgoing frame;
        // the resting RDS frame also clears the WebGL canvas beneath it, so no old
        // Gabor patch can survive under the stereogram overlay.
        expect(paints(gabor.log)).toEqual(['clearRect', 'fillRect']);

        gabor.log.length = 0;
        session.setMode('gabor');
        // …and the returning Gabor mode gets its idle frame exactly once.
        expect(paints(gabor.log)).toEqual(['clearRect', 'fillRect']);
    });
});
