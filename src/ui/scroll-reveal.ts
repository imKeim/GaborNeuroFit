/**
 * @file scroll-reveal.ts
 * @description Task F: the settings accordion scrolls its own panel into view. The
 * reference used `scrollTo({ behavior: 'smooth' })`, and Chromium does not cancel
 * that browser-driven animation when the user turns the wheel — the deltas are added
 * on top of it and the animation keeps running to its own target, so for a few
 * hundred milliseconds the sheet moves at the sum of two speeds and then jumps.
 *
 * This controller drives the same movement itself with a short ease-out loop and
 * yields to the first sign of user intent: a wheel, a touch, a scroll key or a
 * pointer press inside the container stops it exactly where it stands, and a cancel
 * before the first frame leaves the sheet untouched. A scroll it did not make stops
 * it too, so a scrollbar, an anchor or another controller always wins. Nothing is
 * ever blocked or swallowed — the listeners are passive, nothing calls
 * `preventDefault`, and none of them outlive the reveal.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

/** The 220 ms the sheet needs to lay the opened panel out before the reveal moves. */
export const SCROLL_REVEAL_DELAY = 220;
/** Short enough to read as "the sheet settles", long enough for the eye to follow. */
export const SCROLL_REVEAL_DURATION = 240;
/** The gap the reference left above the opened header. */
export const SCROLL_REVEAL_GAP = 12;

/**
 * The slice of the browser the reveal needs: two timer kinds and nothing else.
 * Tests hand in a clock they step by hand, so no real time has to pass.
 */
export interface RevealClock {
    /** One-shot timer, `window.setTimeout` shaped. */
    timeout(callback: () => void, delay: number): number;
    clearTimeout(handle: number): void;
    /** One animation frame, `requestAnimationFrame` shaped: the callback gets its timestamp. */
    frame(callback: (time: number) => void): number;
    cancelFrame(handle: number): void;
}

export interface ScrollRevealOptions {
    /** Defaults to `SCROLL_REVEAL_DELAY`; the sheet needs it to finish the layout. */
    delay?: number;
    /** Defaults to `SCROLL_REVEAL_DURATION`. */
    duration?: number;
    /** Defaults to `SCROLL_REVEAL_GAP`. */
    gap?: number;
    clock?: RevealClock;
    /** Defaults to the live `prefers-reduced-motion: reduce` query. */
    reduceMotion?: () => boolean;
}

export interface ScrollReveal {
    /**
     * Stops the reveal where it is — no further frame, no jump. Called before the
     * first frame it prevents the movement from starting at all.
     */
    cancel(): void;
}

/** Keys the container scrolls on by itself; pressing one is user intent. */
const SCROLL_KEYS = new Set([
    'PageUp',
    'PageDown',
    'Home',
    'End',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    ' ',
    'Spacebar',
]);

const INTENT_EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

const browserClock: RevealClock = {
    timeout: (callback, delay) => window.setTimeout(callback, delay),
    clearTimeout: (handle) => window.clearTimeout(handle),
    frame: (callback) => window.requestAnimationFrame(callback),
    cancelFrame: (handle) => window.cancelAnimationFrame(handle),
};

function prefersReducedMotion(): boolean {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Cubic ease-out: the sheet leaves at full speed and settles into place. */
function easeOut(progress: number): number {
    return 1 - (1 - progress) ** 3;
}

/**
 * Brings `header` to `gap` pixels below the top of `container`, inside `container`.
 * The delay exists so the opened panel has been laid out before the header is
 * measured; the target is therefore read at the last possible moment.
 */
export function revealInView(
    container: HTMLElement,
    header: HTMLElement,
    options: ScrollRevealOptions = {}
): ScrollReveal {
    const delay = options.delay ?? SCROLL_REVEAL_DELAY;
    const duration = options.duration ?? SCROLL_REVEAL_DURATION;
    const gap = options.gap ?? SCROLL_REVEAL_GAP;
    const clock = options.clock ?? browserClock;
    const reduceMotion = options.reduceMotion ?? prefersReducedMotion;

    let stopped = false;
    let startHandle: number | null = null;
    let frameHandle: number | null = null;
    let startedAt: number | null = null;
    let from = 0;
    let to = 0;
    /** The offset this reveal wrote last; anything else is somebody else's scroll. */
    let written: number | null = null;

    function stop(): void {
        if (stopped) return;
        stopped = true;
        if (startHandle !== null) clock.clearTimeout(startHandle);
        if (frameHandle !== null) clock.cancelFrame(frameHandle);
        startHandle = frameHandle = null;
        for (const type of INTENT_EVENTS) container.removeEventListener(type, onIntent);
    }

    function onIntent(event: Event): void {
        // A key that does not scroll is not a reason to abandon the reveal.
        if (event.type === 'keydown' && !SCROLL_KEYS.has((event as KeyboardEvent).key)) return;
        stop();
    }

    /**
     * The listeners go on in a microtask, after the gesture that opened the panel has
     * finished dispatching: a Space on the header would otherwise reach the container
     * we are listening on (it is an ancestor) and cancel the reveal it just started.
     * A microtask also runs before any new input task, so a wheel that follows the
     * click is still caught — a 0 ms timer would lose that race to the input queue.
     */
    function listen(): void {
        if (stopped) return;
        for (const type of INTENT_EVENTS) container.addEventListener(type, onIntent, { passive: true });
    }

    function step(time: number): void {
        frameHandle = null;
        if (stopped) return;
        // Any scroll that is not one of our own writes means something else already
        // owns the sheet — a scrollbar, a programmatic scroll, a stale frame. Yield.
        if (written !== null && Math.abs(container.scrollTop - written) > 1) {
            stop();
            return;
        }
        if (startedAt === null) startedAt = time;
        const progress = duration <= 0 ? 1 : Math.min(1, (time - startedAt) / duration);
        if (progress >= 1) {
            container.scrollTop = to;
            stop();
            return;
        }
        written = from + (to - from) * easeOut(progress);
        container.scrollTop = written;
        frameHandle = clock.frame(step);
    }

    function begin(): void {
        startHandle = null;
        if (stopped) return;
        const headerTop = header.getBoundingClientRect().top;
        from = container.scrollTop;
        written = from;
        to = from + (headerTop - container.getBoundingClientRect().top) - gap;
        // Nothing to do: do not spend a frame or a listener on a header already in place.
        if (to === from) {
            stop();
            return;
        }
        if (reduceMotion()) {
            container.scrollTop = to;
            stop();
            return;
        }
        frameHandle = clock.frame(step);
    }

    queueMicrotask(listen);
    startHandle = clock.timeout(begin, delay);

    return { cancel: stop };
}
