/**
 * @file press-sound.test.ts
 * @description Every interface control answers a press with the UI tick, except the
 * few that already play a cue of their own. This predicate is the single source of
 * "which press ticks", so the shell needs no per-button wiring.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { installPressSound, pressSoundTarget } from '../ui/sound/press-sound';

const body = (html: string): void => {
    document.body.innerHTML = html;
};

/** Dispatch on `element` and hand the settled event back: `target` survives the dispatch. */
const fire = (element: Element, event: Event): Event => {
    element.dispatchEvent(event);
    return event;
};

const clickOn = (element: Element): Event => fire(element, new MouseEvent('click', { bubbles: true, cancelable: true }));
const keyOn = (element: Element, key: string, repeat = false): Event =>
    fire(element, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, repeat }));

afterEach(() => {
    document.body.innerHTML = '';
});

describe('pressSoundTarget', () => {
    it('finds the control behind an inner element', () => {
        body('<button id="b"><span id="inner">OK</span></button>');
        const inner = document.getElementById('inner') as HTMLElement;
        expect(pressSoundTarget(clickOn(inner))?.id).toBe('b');
    });

    it('accepts a plain button', () => {
        body('<button id="b">OK</button>');
        expect(pressSoundTarget(clickOn(document.getElementById('b') as HTMLElement))?.id).toBe('b');
    });

    it('ignores a press that is not on a control', () => {
        body('<div id="d">text</div>');
        expect(pressSoundTarget(clickOn(document.getElementById('d') as HTMLElement))).toBeNull();
    });

    it('ignores a disabled control', () => {
        body('<button id="b" disabled>OK</button>');
        expect(pressSoundTarget(clickOn(document.getElementById('b') as HTMLElement))).toBeNull();
    });

    it('ignores a control that renders itself unavailable', () => {
        body('<div id="b" role="button" aria-disabled="true">OK</div>');
        expect(pressSoundTarget(clickOn(document.getElementById('b') as HTMLElement))).toBeNull();
    });

    it('leaves a control that already owns its cue to that cue', () => {
        body(
            '<button id="btn-pause" class="control-btn">⏸️</button>' +
                '<button id="btn-timer-toggle" class="timer-round">▶</button>' +
                '<button id="btn-timer-reset" class="timer-round">↺</button>'
        );
        for (const id of ['btn-pause', 'btn-timer-toggle', 'btn-timer-reset']) {
            expect(pressSoundTarget(clickOn(document.getElementById(id) as HTMLElement))).toBeNull();
        }
    });

    it('leaves the clinical controls and their confirmations to their own cues', () => {
        body(
            '<button id="btn-start">Start</button>' +
                '<button id="btn-left">Left</button>' +
                '<button id="btn-reset">Reset</button>' +
                '<button class="close-btn">OK</button>' +
                '<button class="nudge-btn">+</button>' +
                '<button id="btn-export-csv">Export</button>'
        );
        for (const id of ['btn-start', 'btn-left', 'btn-reset', 'btn-export-csv']) {
            expect(pressSoundTarget(clickOn(document.getElementById(id) as HTMLElement))).toBeNull();
        }
        for (const el of Array.from(document.querySelectorAll('.close-btn, .nudge-btn'))) {
            expect(pressSoundTarget(clickOn(el))).toBeNull();
        }
    });

    it('accepts a role=button element', () => {
        body('<div id="b" role="button" tabindex="0">Gabor &amp; Speed</div>');
        expect(pressSoundTarget(clickOn(document.getElementById('b') as HTMLElement))?.id).toBe('b');
    });

    it('accepts Enter on a role=button element, which never synthesises a click', () => {
        body('<div id="b" role="button" tabindex="0">Gabor &amp; Speed</div>');
        expect(pressSoundTarget(keyOn(document.getElementById('b') as HTMLElement, 'Enter'))?.id).toBe('b');
        expect(pressSoundTarget(keyOn(document.getElementById('b') as HTMLElement, ' '))?.id).toBe('b');
    });

    it('leaves Enter on a native button to the click it synthesises', () => {
        body('<button id="b">OK</button>');
        expect(pressSoundTarget(keyOn(document.getElementById('b') as HTMLElement, 'Enter'))).toBeNull();
    });

    it('ignores other keys and auto-repeat', () => {
        body('<div id="b" role="button" tabindex="0">Header</div>');
        const header = document.getElementById('b') as HTMLElement;
        expect(pressSoundTarget(keyOn(header, 'a'))).toBeNull();
        expect(pressSoundTarget(keyOn(header, 'Enter', true))).toBeNull();
    });
});

describe('installPressSound', () => {
    it('ticks once for an interface control', () => {
        body('<button id="b">OK</button>');
        const play = vi.fn();
        const stop = installPressSound(play);

        clickOn(document.getElementById('b') as HTMLElement);

        expect(play).toHaveBeenCalledTimes(1);
        stop();
    });

    it('stays silent for a control that owns its cue', () => {
        body('<button id="btn-mute" class="control-btn">🔊</button>');
        const play = vi.fn();
        const stop = installPressSound(play);

        clickOn(document.getElementById('btn-mute') as HTMLElement);

        expect(play).not.toHaveBeenCalled();
        stop();
    });

    it('ticks a role=button element from the keyboard as well', () => {
        body('<div id="b" role="button" tabindex="0">Header</div>');
        const play = vi.fn();
        const stop = installPressSound(play);

        keyOn(document.getElementById('b') as HTMLElement, 'Enter');

        expect(play).toHaveBeenCalledTimes(1);
        stop();
    });

    it('detaches on disposal', () => {
        body('<button id="b">OK</button>');
        const play = vi.fn();
        const stop = installPressSound(play);
        stop();

        clickOn(document.getElementById('b') as HTMLElement);

        expect(play).not.toHaveBeenCalled();
    });
});
