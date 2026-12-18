/**
 * @file scroll-reveal.test.ts
 * @description The opened accordion jumps to the top of the settings sheet at once:
 * one `scrollTop` write with the 12 px gap, clamped inside the scrollable range.
 */

import { describe, expect, it } from 'vitest';
import { SCROLL_REVEAL_GAP, revealInView } from '../ui/scroll-reveal';

interface FakeScrollable {
    element: HTMLElement;
    writes: number[];
    value(): number;
}

function fakeScrollable(options: { from: number; top?: number; scrollHeight?: number; clientHeight?: number }): FakeScrollable {
    let value = options.from;
    const top = options.top ?? 0;
    const writes: number[] = [];
    const element = {
        get scrollTop() {
            return value;
        },
        set scrollTop(next: number) {
            value = next;
            writes.push(next);
        },
        offsetTop: top,
        offsetParent: null as unknown as HTMLElement | null,
        scrollHeight: options.scrollHeight ?? 1000,
        clientHeight: options.clientHeight ?? 400,
    };
    return { element: element as unknown as HTMLElement, writes, value: () => value };
}

/** Header positioned `contentOffset` px inside the scroll container's content. */
function fakeHeader(container: FakeScrollable, contentOffset: number): HTMLElement {
    return {
        offsetTop: contentOffset,
        offsetParent: container.element,
    } as unknown as HTMLElement;
}

describe('instant accordion reveal', () => {
    it('jumps to the header with the 12 px gap in one synchronous write', () => {
        const body = fakeScrollable({ from: 30, top: 100 });
        // Content offset 330 from the container's top = 300 px below the 30 px scroll.
        revealInView(body.element, fakeHeader(body, 330));
        expect(body.writes).toEqual([330 - SCROLL_REVEAL_GAP]);
        expect(body.value()).toBe(318);
    });

    it('clamps to the top when the header sits above the reveal line', () => {
        const body = fakeScrollable({ from: 5, top: 100 });
        revealInView(body.element, fakeHeader(body, 2));
        expect(body.writes).toEqual([0]);
    });

    it('clamps to the bottom of the scrollable range', () => {
        const body = fakeScrollable({ from: 50, top: 0, scrollHeight: 500, clientHeight: 400 });
        revealInView(body.element, fakeHeader(body, 900));
        expect(body.writes).toEqual([100]);
    });

    it('does not write when the header already sits at the reveal line', () => {
        const body = fakeScrollable({ from: 30, top: 100 });
        revealInView(body.element, fakeHeader(body, 42));
        expect(body.writes).toEqual([]);
        expect(body.value()).toBe(30);
    });

    it('accepts a custom gap', () => {
        const body = fakeScrollable({ from: 0, top: 0 });
        revealInView(body.element, fakeHeader(body, 200), 20);
        expect(body.value()).toBe(180);
    });
});
