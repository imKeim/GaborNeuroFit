/**
 * @file use-hotkeys.test.ts
 * @description Binding table of the shell keyboard contract. The three HUD panels
 * open from the keyboard exactly where their top-bar buttons are enabled, the
 * panel keys toggle the open sheet, the gameplay keys keep their own meaning, and
 * a text field, a dialog or the fusion test swallows the panel keys.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, type App } from 'vue';
import { useHotkeys, type HotkeyActions, type HotkeyPanel } from '../app/useHotkeys';

interface Harness {
    /** Ordered log of the actions the key table fired. */
    readonly calls: string[];
    readonly actions: HotkeyActions;
}

function createHarness(overrides: Partial<HotkeyActions> = {}): Harness {
    const calls: string[] = [];
    const actions: HotkeyActions = {
        primary: () => calls.push('primary'),
        answer: (direction) => calls.push(`answer:${direction}`),
        togglePause: () => calls.push('pause'),
        toggleMute: () => calls.push('mute'),
        closeOverlay: () => calls.push('close'),
        resetDeviation: () => calls.push('reset'),
        isOverlayOpen: () => false,
        activeSheet: () => null,
        modalBlocksHotkeys: () => false,
        openPanel: (panel) => calls.push(`panel:${panel}`),
        isPanelEnabled: () => true,
        canMoveTarget: () => false,
        moveTarget: (dx, dy) => calls.push(`move:${dx},${dy}`),
        ...overrides,
    };
    return { calls, actions };
}

let app: App | null = null;
let host: HTMLElement | null = null;

function mount(actions: HotkeyActions): void {
    host = document.createElement('div');
    document.body.appendChild(host);
    app = createApp(defineComponent({
        setup() {
            useHotkeys(actions);
            return () => h('div');
        },
    }));
    app.mount(host);
}

afterEach(() => {
    app?.unmount();
    app = null;
    host?.remove();
    host = null;
    vi.useRealTimers();
});

/** Dispatch a keydown where the browser would: window, or the focused element. */
function press(key: string, target: EventTarget = window): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
}

/** The matching `keyup`; the movement keys only stop on release. */
function release(key: string): void {
    window.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
}

type KeyCase = readonly [HotkeyPanel, readonly string[]];

/** Approved map: the EN letter and the letter of the same physical key on RU. */
const PANEL_KEYS: readonly KeyCase[] = [
    ['info', ['h', 'р']],
    ['stats', ['c', 'с']],
    ['settings', [',', 'б']],
];

describe('useHotkeys: HUD panel keys', () => {
    for (const [panel, keys] of PANEL_KEYS) {
        for (const key of keys) {
            it(`opens ${panel} with "${key}"`, () => {
                const harness = createHarness();
                mount(harness.actions);

                const event = press(key);

                expect(harness.calls).toEqual([`panel:${panel}`]);
                expect(event.defaultPrevented).toBe(true);
            });
        }
    }

    it('does not reuse the gameplay keys', () => {
        const harness = createHarness();
        mount(harness.actions);

        press('d');
        press('p');

        expect(harness.calls).toEqual(['answer:right', 'pause']);
    });

    it('ignores a panel whose HUD action is disabled', () => {
        const harness = createHarness({ isPanelEnabled: (panel) => panel !== 'stats' });
        mount(harness.actions);

        const blocked = press('c');
        expect(harness.calls).toEqual([]);
        expect(blocked.defaultPrevented).toBe(false);

        // The other two stay live: availability is per panel, not global.
        press('h');
        press(',');
        expect(harness.calls).toEqual(['panel:info', 'panel:settings']);
    });

    it('leaves the released movement keys off the panel table', () => {
        const harness = createHarness();
        mount(harness.actions);

        for (const key of ['s', 'ы']) {
            const event = press(key);
            expect(event.defaultPrevented).toBe(false);
        }

        expect(harness.calls).toEqual([]);
    });

    it('closes the open sheet with its own key instead of opening a second one', () => {
        const harness = createHarness({ isOverlayOpen: () => true, activeSheet: () => 'info' });
        mount(harness.actions);

        const event = press('h');

        expect(harness.calls).toEqual(['close']);
        expect(event.defaultPrevented).toBe(true);
    });

    it('recognises the RU twin of the open sheet', () => {
        const harness = createHarness({ isOverlayOpen: () => true, activeSheet: () => 'settings' });
        mount(harness.actions);

        const event = press('б');

        expect(harness.calls).toEqual(['close']);
        expect(event.defaultPrevented).toBe(true);
    });

    it('switches to another sheet without closing first', () => {
        const harness = createHarness({ isOverlayOpen: () => true, activeSheet: () => 'info' });
        mount(harness.actions);

        const event = press('c');

        // One action only: a close would resume the runtime for a frame.
        expect(harness.calls).toEqual(['panel:stats']);
        expect(event.defaultPrevented).toBe(true);
    });

    it('still closes its sheet when the HUD button behind it is greyed', () => {
        // `AppShell` keeps the active sheet's own key live while the top bar is
        // disabled; the toggle must not depend on the button flag.
        const harness = createHarness({
            isOverlayOpen: () => true,
            activeSheet: () => 'stats',
            isPanelEnabled: () => false,
        });
        mount(harness.actions);

        press('c');

        expect(harness.calls).toEqual(['close']);
    });

    it('ignores the OS auto-repeat of a held panel key', () => {
        const harness = createHarness({ isOverlayOpen: () => true, activeSheet: () => 'info' });
        mount(harness.actions);

        const repeat = new KeyboardEvent('keydown', { key: 'c', repeat: true, bubbles: true, cancelable: true });
        window.dispatchEvent(repeat);

        expect(harness.calls).toEqual([]);
        expect(repeat.defaultPrevented).toBe(false);
    });

    it('blocks all panel keys behind a dialog or the fusion test', () => {
        const harness = createHarness({
            isOverlayOpen: () => true,
            activeSheet: () => 'info',
            modalBlocksHotkeys: () => true,
        });
        mount(harness.actions);

        for (const [, keys] of PANEL_KEYS) {
            for (const key of keys) press(key);
        }

        expect(harness.calls).toEqual([]);
    });

    it('keeps Escape live behind a dialog', () => {
        const harness = createHarness({
            isOverlayOpen: () => true,
            activeSheet: () => 'info',
            modalBlocksHotkeys: () => true,
        });
        mount(harness.actions);

        press('Escape');

        expect(harness.calls).toEqual(['close']);
    });

    it('keeps the gameplay keys dead while a sheet is open', () => {
        const harness = createHarness({ isOverlayOpen: () => true, activeSheet: () => 'info' });
        mount(harness.actions);

        for (const key of ['d', 'p', 'm', 'r', ' ', 'w', 's']) press(key);

        expect(harness.calls).toEqual([]);
    });

    it('swallows all three inside a text field', () => {
        const harness = createHarness();
        mount(harness.actions);

        const input = document.createElement('input');
        input.type = 'text';
        document.body.appendChild(input);

        for (const [, keys] of PANEL_KEYS) {
            for (const key of keys) press(key, input);
        }

        expect(harness.calls).toEqual([]);
        input.remove();
    });

    it('leaves unrelated letters alone', () => {
        const harness = createHarness();
        mount(harness.actions);

        for (const key of ['k', 'z', 'q', 'ц']) press(key);

        expect(harness.calls).toEqual([]);
    });
});

/**
 * The reset button of the synoptophore promises `[R]` in its own label
 * (`hud.hintBtnReset`), and `main:src/ui/controls.ts:342` binds the physical R on
 * both layouts. The key only asks for a reset; `session.resetTarget()` stays the
 * authority and is a no-op outside `synoptophore`/`aligning`.
 */
describe('useHotkeys: synoptophore deviation reset', () => {
    for (const key of ['r', 'к']) {
        it(`resets the deviation with "${key}"`, () => {
            const harness = createHarness();
            mount(harness.actions);

            const event = press(key);

            expect(harness.calls).toEqual(['reset']);
            expect(event.defaultPrevented).toBe(true);
        });
    }

    it('does not reset while a modifier is held', () => {
        const harness = createHarness();
        mount(harness.actions);

        for (const modifier of ['ctrlKey', 'metaKey', 'altKey'] as const) {
            const event = new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true, [modifier]: true });
            window.dispatchEvent(event);
            expect(event.defaultPrevented).toBe(false);
        }

        expect(harness.calls).toEqual([]);
    });

    it('does not reset inside a text field', () => {
        const harness = createHarness();
        mount(harness.actions);

        const input = document.createElement('input');
        input.type = 'text';
        document.body.appendChild(input);

        press('r', input);
        press('к', input);

        expect(harness.calls).toEqual([]);
        input.remove();
    });

    it('does not reset while an overlay is open', () => {
        const harness = createHarness({ isOverlayOpen: () => true });
        mount(harness.actions);

        press('r');
        press('к');

        expect(harness.calls).toEqual([]);
    });

    it('keeps the reset independent of a disabled HUD panel', () => {
        const harness = createHarness({ isPanelEnabled: () => false });
        mount(harness.actions);

        press('r');

        expect(harness.calls).toEqual(['reset']);
    });
});

/**
 * `main:src/ui/controls.ts:75-120,323-340`: inside the synoptophore alignment the
 * movement keys are held, not tapped. One step lands immediately, then the loop
 * repeats at 20 Hz after a 250 ms delay, and opposite keys cancel on each axis.
 * Everywhere else the same physical keys keep their old meaning.
 */
describe('useHotkeys: synoptophore target movement', () => {
    const movable = { canMoveTarget: () => true };

    it('moves with one immediate step, then after 250 ms repeats every 50 ms', () => {
        vi.useFakeTimers();
        const harness = createHarness(movable);
        mount(harness.actions);

        const event = press('w');

        expect(event.defaultPrevented).toBe(true);
        expect(harness.calls).toEqual(['move:0,-1']);

        vi.advanceTimersByTime(249);
        expect(harness.calls).toEqual(['move:0,-1']);

        // The 250 ms timer only starts the interval; the first repeat is one
        // 50 ms tick later.
        vi.advanceTimersByTime(1);
        expect(harness.calls).toEqual(['move:0,-1']);

        vi.advanceTimersByTime(50);
        expect(harness.calls).toEqual(['move:0,-1', 'move:0,-1']);

        vi.advanceTimersByTime(50);
        expect(harness.calls).toHaveLength(3);
    });

    it('stops on keyup and never resumes', () => {
        vi.useFakeTimers();
        const harness = createHarness(movable);
        mount(harness.actions);

        press('ArrowRight');
        vi.advanceTimersByTime(300);
        const held = harness.calls.length;
        expect(held).toBeGreaterThan(1);

        release('ArrowRight');
        vi.advanceTimersByTime(500);

        expect(harness.calls).toHaveLength(held);
    });

    it('clears the held set when the window loses focus', () => {
        vi.useFakeTimers();
        const harness = createHarness(movable);
        mount(harness.actions);

        press('ы');
        vi.advanceTimersByTime(300);
        const held = harness.calls.length;
        expect(held).toBeGreaterThan(1);

        window.dispatchEvent(new Event('blur'));
        vi.advanceTimersByTime(500);

        expect(harness.calls).toHaveLength(held);
    });

    it('combines a chord on both axes', () => {
        vi.useFakeTimers();
        const harness = createHarness(movable);
        mount(harness.actions);

        press('w');
        press('d');

        expect(harness.calls).toEqual(['move:0,-1', 'move:1,-1']);
    });

    it('cancels opposite keys instead of double-stepping', () => {
        vi.useFakeTimers();
        const harness = createHarness(movable);
        mount(harness.actions);

        press('w');
        press('ArrowDown');

        // Up and down are both held, so `dy` is 0 and nothing is dispatched; the
        // ticks of the loop must not double-step either axis.
        expect(harness.calls).toEqual(['move:0,-1']);

        vi.advanceTimersByTime(300);
        expect(harness.calls).toEqual(['move:0,-1']);
    });

    it('does not start a second loop on the key auto-repeat', () => {
        vi.useFakeTimers();
        const harness = createHarness(movable);
        mount(harness.actions);

        press('w');
        const repeat = new KeyboardEvent('keydown', { key: 'w', repeat: true, bubbles: true, cancelable: true });
        window.dispatchEvent(repeat);

        expect(harness.calls).toEqual(['move:0,-1']);

        // A single loop: the immediate step plus the one tick at 300 ms.
        vi.advanceTimersByTime(300);
        expect(harness.calls).toHaveLength(2);
    });

    it('wins over the answer branch while the target is movable', () => {
        vi.useFakeTimers();
        const harness = createHarness(movable);
        mount(harness.actions);

        press('a');
        release('a');
        press('ArrowLeft');
        release('ArrowLeft');
        press('s');
        release('s');

        expect(harness.calls).toEqual(['move:-1,0', 'move:-1,0', 'move:0,1']);
    });

    it('opens the dashboard while the target is movable', () => {
        vi.useFakeTimers();
        const harness = createHarness(movable);
        mount(harness.actions);

        // The panel table answers first and `c` is not a movement key, so the
        // dashboard opens even while the target may be nudged.
        press('c');

        expect(harness.calls).toEqual(['panel:stats']);
    });

    it('keeps the movement keys inert and the answers live outside the alignment', () => {
        const harness = createHarness();
        mount(harness.actions);

        for (const key of ['w', 's', 'ц', 'ы']) {
            const event = press(key);
            expect(event.defaultPrevented).toBe(false);
        }

        expect(harness.calls).toEqual([]);

        press('a');
        press('ArrowLeft');

        expect(harness.calls).toEqual(['answer:left', 'answer:left']);
    });
});
