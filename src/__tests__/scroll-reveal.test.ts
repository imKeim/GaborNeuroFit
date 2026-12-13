/**
 * @file scroll-reveal.test.ts
 * @description Task F: the accordion reveal has to follow the eye and yield to the
 * hand. `behavior: 'smooth'` could not be cancelled by a wheel, so this module owns
 * the movement and its own clock: every case below steps a fake clock, so no real
 * time passes and each assertion is about the contract, not about the frame rate.
 */

import { describe, expect, it } from 'vitest';
import {
    SCROLL_REVEAL_DELAY,
    SCROLL_REVEAL_DURATION,
    SCROLL_REVEAL_GAP,
    revealInView,
    type RevealClock,
} from '../ui/scroll-reveal';

/** What one `requestAnimationFrame` costs in the fake clock. */
const FRAME = 16;

interface Timer {
    handle: number;
    at: number;
    run: () => void;
}

/** A clock the test steps: timers and frames fire in due order, with real stamps. */
class FakeClock implements RevealClock {
    time = 0;
    frames = 0;
    private nextHandle = 1;
    private readonly queue = new Map<number, Timer>();

    timeout(callback: () => void, delay: number): number {
        return this.schedule(callback, delay);
    }

    clearTimeout(handle: number): void {
        this.queue.delete(handle);
    }

    frame(callback: (time: number) => void): number {
        this.frames += 1;
        // The stamp is read when the frame fires, like the browser does.
        return this.schedule(() => callback(this.time), FRAME);
    }

    cancelFrame(handle: number): void {
        this.queue.delete(handle);
    }

    /** Everything still scheduled; empty means nothing can move any more. */
    pending(): number {
        return this.queue.size;
    }

    /** Runs everything due within `ms`, in order, and lands on the new time. */
    advance(ms: number): void {
        const until = this.time + ms;
        for (;;) {
            const due = [...this.queue.values()]
                .filter((timer) => timer.at <= until)
                .sort((a, b) => a.at - b.at || a.handle - b.handle)[0];
            if (!due) break;
            this.queue.delete(due.handle);
            this.time = due.at;
            due.run();
        }
        this.time = until;
    }

    private schedule(run: () => void, delay: number): number {
        const handle = this.nextHandle++;
        this.queue.set(handle, { handle, at: this.time + delay, run });
        return handle;
    }
}

interface FakeBody {
    element: HTMLElement;
    /** Every value written to `scrollTop`, in order. */
    writes: number[];
    offset(): number;
    /** Moves the container without going through the reveal, like another scroller. */
    move(next: number): void;
    /** Listeners still attached for this event type. */
    count(type: string): number;
    /** Dispatches an event at the container; returns whether it was swallowed. */
    fire(type: string, key?: string): boolean;
}

/** A plain object standing in for the scroll container: jsdom has no layout. */
function fakeBody(from: number, top = 0): FakeBody {
    let value = from;
    const writes: number[] = [];
    const handlers = new Map<string, Set<(event: Event) => void>>();

    const element = {
        get scrollTop() {
            return value;
        },
        set scrollTop(next: number) {
            value = next;
            writes.push(next);
        },
        getBoundingClientRect: () => ({ top, bottom: top, height: 0, left: 0, right: 0, width: 0, x: 0, y: top }),
        addEventListener: (type: string, handler: (event: Event) => void) => {
            const set = handlers.get(type) ?? new Set();
            set.add(handler);
            handlers.set(type, set);
        },
        removeEventListener: (type: string, handler: (event: Event) => void) => {
            handlers.get(type)?.delete(handler);
        },
    };

    return {
        element: element as unknown as HTMLElement,
        writes,
        offset: () => value,
        move: (next) => {
            value = next;
        },
        count: (type) => handlers.get(type)?.size ?? 0,
        fire: (type, key) => {
            let swallowed = false;
            const event = {
                type,
                key,
                preventDefault: () => {
                    swallowed = true;
                },
            } as unknown as Event;
            for (const handler of handlers.get(type) ?? []) handler(event);
            return swallowed;
        },
    };
}

function fakeHeader(top: number): HTMLElement {
    return {
        getBoundingClientRect: () => ({ top, bottom: top, height: 0, left: 0, right: 0, width: 0, x: 0, y: top }),
    } as unknown as HTMLElement;
}

/** Header 300 px below the top of the body, minus the gap: the target is 288. */
const TARGET = 300 - SCROLL_REVEAL_GAP;

interface Rig {
    body: FakeBody;
    clock: FakeClock;
    reveal: ReturnType<typeof revealInView>;
}

function rig(from = 0, reduceMotion = false): Rig {
    const body = fakeBody(from);
    const clock = new FakeClock();
    const reveal = revealInView(body.element, fakeHeader(300), {
        clock,
        reduceMotion: () => reduceMotion,
    });
    // The listeners go on in a microtask, after the opening gesture.
    return { body, clock, reveal };
}

/** Flushes the microtask of the reveal, so the intent listeners are on. */
async function attached(rig: Rig): Promise<Rig> {
    await Promise.resolve();
    return rig;
}

/** Runs the rest of the 220 ms wait and the first frame, so the next step moves. */
function toMoving(clock: FakeClock): void {
    clock.advance(SCROLL_REVEAL_DELAY - clock.time + FRAME);
}

describe('accordion scroll reveal', () => {
    it('waits out the layout, then steps the offset towards the header', async () => {
        const { body, clock } = await attached(rig());

        clock.advance(SCROLL_REVEAL_DELAY - 1);
        expect(body.offset()).toBe(0);
        expect(body.writes).toEqual([]);

        toMoving(clock);
        // The first frame only fixes the start time: it writes the offset it found.
        expect(body.offset()).toBe(0);

        clock.advance(64);
        const mid = body.offset();
        expect(mid).toBeGreaterThan(0);
        expect(mid).toBeLessThan(TARGET);
        expect(body.writes.length).toBeGreaterThan(2);

        // Ease-out: the first quarter of the time covers more than a quarter of the way.
        expect(mid).toBeGreaterThan(TARGET / 4);

        clock.advance(SCROLL_REVEAL_DURATION);
        expect(body.offset()).toBe(TARGET);
    });

    it('freezes at the current offset when the wheel turns', async () => {
        const { body, clock } = await attached(rig());
        toMoving(clock);
        clock.advance(80);

        const frozen = body.offset();
        expect(frozen).toBeGreaterThan(0);

        body.fire('wheel');
        const written = body.writes.length;
        clock.advance(1000);

        expect(body.offset()).toBe(frozen);
        expect(body.writes.length).toBe(written);
        expect(clock.pending()).toBe(0);
    });

    it('never starts when the wheel turns during the 220 ms wait', async () => {
        const { body, clock } = await attached(rig());

        clock.advance(100);
        body.fire('wheel');
        clock.advance(1000);

        expect(body.writes).toEqual([]);
        expect(clock.frames).toBe(0);
    });

    it('never starts when the reveal is cancelled during the wait', async () => {
        const { body, clock, reveal } = await attached(rig());

        clock.advance(100);
        reveal.cancel();
        clock.advance(1000);

        expect(body.writes).toEqual([]);
        expect(clock.frames).toBe(0);
        expect(body.count('wheel')).toBe(0);
    });

    it('is not cancelled by the gesture that opened the panel', async () => {
        const opener = rig();
        // The opening click dispatches its own pointer press (and a stray wheel could
        // already be in flight) before the listeners exist; none of it may cancel.
        opener.body.fire('pointerdown');
        opener.body.fire('wheel');

        await attached(opener);
        expect(opener.body.count('wheel')).toBe(1);

        toMoving(opener.clock);
        opener.clock.advance(SCROLL_REVEAL_DURATION);
        expect(opener.body.offset()).toBe(TARGET);
    });

    it('does not listen at all when it is cancelled before the microtask', async () => {
        const { body, reveal } = rig();
        reveal.cancel();
        await Promise.resolve();
        expect(body.count('wheel')).toBe(0);
        expect(body.count('keydown')).toBe(0);
    });

    it('yields to a scroll it did not make', async () => {
        const { body, clock } = await attached(rig());
        toMoving(clock);
        clock.advance(64);

        // Another scroller (a scrollbar drag before the listener existed, a jump to an
        // anchor, another controller) owns the sheet now: our next frame must not win.
        body.move(500);
        const written = body.writes.length;
        clock.advance(1000);

        expect(body.offset()).toBe(500);
        expect(body.writes.length).toBe(written);
        expect(body.count('wheel')).toBe(0);
    });

    it('treats a touch and a pointer press as intent', async () => {
        for (const type of ['touchstart', 'pointerdown']) {
            const { body, clock } = await attached(rig());
            toMoving(clock);
            clock.advance(80);
            const frozen = body.offset();
            body.fire(type);
            clock.advance(1000);
            expect(body.offset()).toBe(frozen);
        }
    });

    it('cancels on scroll keys and ignores a letter key', async () => {
        const letter = await attached(rig());
        toMoving(letter.clock);
        letter.clock.advance(64);
        const before = letter.body.offset();
        letter.body.fire('keydown', 'a');
        letter.clock.advance(64);
        expect(letter.body.offset()).toBeGreaterThan(before);

        for (const key of ['PageDown', 'Home', 'End', 'ArrowUp', 'ArrowRight', ' ']) {
            const { body, clock } = await attached(rig());
            toMoving(clock);
            clock.advance(64);
            const frozen = body.offset();
            body.fire('keydown', key);
            clock.advance(1000);
            expect(body.offset()).toBe(frozen);
        }
    });

    it('lands exactly on the target and lets go of the listeners', async () => {
        const { body, clock } = await attached(rig());
        toMoving(clock);

        clock.advance(SCROLL_REVEAL_DURATION);
        expect(body.writes.at(-1)).toBe(TARGET);
        expect(body.count('wheel')).toBe(0);
        expect(body.count('keydown')).toBe(0);

        // A wheel after the reveal is over is the page's own business.
        body.fire('wheel');
        expect(body.writes.at(-1)).toBe(TARGET);
    });

    it('jumps once, without a single frame, under reduced motion', async () => {
        const { body, clock } = await attached(rig(0, true));

        clock.advance(SCROLL_REVEAL_DELAY - 1);
        expect(body.writes).toEqual([]);

        clock.advance(1);
        expect(body.writes).toEqual([TARGET]);
        expect(clock.frames).toBe(0);

        clock.advance(1000);
        expect(body.writes).toEqual([TARGET]);
    });

    it('never blocks or swallows the gesture that stopped it', async () => {
        const { body, clock } = await attached(rig());
        toMoving(clock);

        expect(body.fire('wheel')).toBe(false);
        expect(body.fire('keydown', 'PageDown')).toBe(false);
    });

    it('keeps the same 220 ms delay and 12 px gap as the reference', async () => {
        const { body, clock } = await attached(rig(40));
        clock.advance(SCROLL_REVEAL_DELAY + FRAME + SCROLL_REVEAL_DURATION);
        expect(body.offset()).toBe(40 + TARGET);
    });

    it('does nothing at all for a header that is already in place', async () => {
        const body = fakeBody(288, 0);
        const clock = new FakeClock();
        // 12 px above the header is exactly where the reveal would put it.
        revealInView(body.element, fakeHeader(SCROLL_REVEAL_GAP), { clock, reduceMotion: () => false });
        await Promise.resolve();
        clock.advance(1000);
        expect(body.writes).toEqual([]);
        expect(clock.frames).toBe(0);
        expect(body.count('wheel')).toBe(0);
    });

    it('survives a second cancel', async () => {
        const { reveal, body, clock } = await attached(rig());
        reveal.cancel();
        expect(() => reveal.cancel()).not.toThrow();
        clock.advance(1000);
        expect(body.writes).toEqual([]);
    });
});
