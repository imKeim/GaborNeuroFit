/**
 * @file use-hotkeys.test.ts
 * @description Binding table of the shell keyboard contract. The three HUD panels
 * open from the keyboard exactly where their top-bar buttons are enabled, the
 * gameplay keys keep their own meaning, and an open sheet or a text field swallows
 * every panel key.
 */

import { afterEach, describe, expect, it } from 'vitest';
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
        openPanel: (panel) => calls.push(`panel:${panel}`),
        isPanelEnabled: () => true,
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
});

/** Dispatch a keydown where the browser would: window, or the focused element. */
function press(key: string, target: EventTarget = window): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
}

type KeyCase = readonly [HotkeyPanel, readonly string[]];

/** Approved map: the EN letter and the letter of the same physical key on RU. */
const PANEL_KEYS: readonly KeyCase[] = [
    ['info', ['h', 'р']],
    ['stats', ['s', 'ы']],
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

        const blocked = press('s');
        expect(harness.calls).toEqual([]);
        expect(blocked.defaultPrevented).toBe(false);

        // The other two stay live: availability is per panel, not global.
        press('h');
        press(',');
        expect(harness.calls).toEqual(['panel:info', 'panel:settings']);
    });

    it('swallows all three while an overlay is open', () => {
        const harness = createHarness({ isOverlayOpen: () => true });
        mount(harness.actions);

        for (const [, keys] of PANEL_KEYS) {
            for (const key of keys) press(key);
        }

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
