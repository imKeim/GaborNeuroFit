/**
 * @file scroll-reveal.ts
 * @description Brings the opened settings accordion header to the top of the sheet
 * in one jump. The reference auto-scrolled with a smooth animation; the owner asked
 * to keep the auto-scroll but make it instant, so there is no timer, easing or
 * gesture listener here — one layout read and one write of `scrollTop`.
 *
 * Layout offsets (`offsetTop`) are used instead of bounding-client rects so a
 * running modal scale-in transform cannot distort the jump; `scroll-margin-top`
 * already reserves the 12 px reveal gap.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

/** Air kept above the opened header inside the scroll body. */
export const SCROLL_REVEAL_GAP = 12;

/** Vertical layout position of an element inside the document flow. */
function layoutTop(element: HTMLElement): number {
    let top = 0;
    let node: HTMLElement | null = element;
    while (node) {
        top += node.offsetTop;
        node = node.offsetParent as HTMLElement | null;
    }
    return top;
}

/**
 * Moves `container` immediately so `header` sits `gap` pixels below its top edge.
 * The write is clamped to the scrollable range, so nothing depends on animation.
 */
export function revealInView(
    container: HTMLElement,
    header: HTMLElement,
    gap = SCROLL_REVEAL_GAP
): void {
    const max = Math.max(0, container.scrollHeight - container.clientHeight);
    const next = Math.min(max, Math.max(0, layoutTop(header) - layoutTop(container) - gap));
    if (Math.abs(next - container.scrollTop) < 0.01) return;
    container.scrollTop = next;
}
