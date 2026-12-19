/**
 * @file hint-affordance.ts
 * @description Touch and mouse affordance of every control that shows a status-bar
 * caption on hover. Mouse, pen hover and keyboard focus keep their existing timing.
 * A finger press shows the caption at once and holds it while the finger stays
 * down; releasing hands over to the standard 2.5 s hover budget. A press held for
 * `LONG_PRESS_MS` is treated as a hover gesture, so its trailing click is
 * swallowed (including the delegated press sound) and a long press never fires
 * the control.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import { onBeforeUnmount, toValue, type MaybeRefOrGetter } from 'vue';
import { useSession } from '../app/useSession';

/** How long a finger must stay down before the press stops being a click. */
export const HINT_LONG_PRESS_MS = 500;
/** Safety window for a long press whose browser never delivered a click. */
const CLICK_GUARD_MS = 600;

let suppressedClick = false;
let suppressedTimer = 0;
let guardInstalled = false;

function clearSuppressedClick(): void {
    if (suppressedTimer !== 0) {
        window.clearTimeout(suppressedTimer);
        suppressedTimer = 0;
    }
    suppressedClick = false;
}

/** Arms the next click to be swallowed as the tail of a long press. */
function armSuppressedClick(): void {
    clearSuppressedClick();
    suppressedClick = true;
    suppressedTimer = window.setTimeout(() => {
        suppressedTimer = 0;
        suppressedClick = false;
    }, CLICK_GUARD_MS);
}

/**
 * Installs the capture guard that swallows the trailing click of a long press
 * before the delegated press sound or any control handler can react. Call it
 * before installing the press sound so the capture order is deterministic.
 */
export function installHintClickGuard(): () => void {
    if (guardInstalled) return () => {};
    guardInstalled = true;

    const onClickCapture = (event: MouseEvent): void => {
        if (!suppressedClick) return;
        clearSuppressedClick();
        event.preventDefault();
        event.stopImmediatePropagation();
    };
    const onPointerDownCapture = (): void => {
        if (suppressedClick) clearSuppressedClick();
    };

    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('pointerdown', onPointerDownCapture, true);

    return () => {
        document.removeEventListener('click', onClickCapture, true);
        document.removeEventListener('pointerdown', onPointerDownCapture, true);
        clearSuppressedClick();
        guardInstalled = false;
    };
}

export interface HintAffordance {
    pointerenter: (event: PointerEvent) => void;
    pointerleave: (event: PointerEvent) => void;
    focusin: () => void;
    focusout: () => void;
    pointerdown: (event: PointerEvent) => void;
    pointerup: (event: PointerEvent) => void;
    pointercancel: (event: PointerEvent) => void;
}

interface ActivePress {
    readonly pointerId: number;
    readonly startedAt: number;
    timer: number;
    long: boolean;
}

/**
 * Binds a hint key to a control through a `v-on` object. The key is read at
 * event time, so computed captions (Pause ↔ Resume) always show the caption of
 * the action the next press will perform.
 */
export function useHintAffordance(key: MaybeRefOrGetter<string>): HintAffordance {
    const session = useSession();
    let press: ActivePress | null = null;

    function clearTimer(state: ActivePress): void {
        if (state.timer !== 0) {
            window.clearTimeout(state.timer);
            state.timer = 0;
        }
    }

    function onPointerEnter(event: PointerEvent): void {
        if (event.pointerType === 'touch') return;
        session.hoverHint(toValue(key));
    }

    function onPointerLeave(event: PointerEvent): void {
        if (event.pointerType === 'touch') return;
        session.hoverHint(null);
    }

    function onFocusIn(): void {
        session.hoverHint(toValue(key), true);
    }

    function onFocusOut(): void {
        session.hoverHint(null);
    }

    function releaseEndListeners(): void {
        window.removeEventListener('pointerup', onPointerUp, true);
        window.removeEventListener('pointercancel', onPointerCancel, true);
    }

    function onPointerDown(event: PointerEvent): void {
        if (event.pointerType !== 'touch' || press !== null) return;
        const element = event.currentTarget;
        if (!(element instanceof HTMLElement)) return;
        if (element.matches(':disabled')) return;

        try {
            element.setPointerCapture(event.pointerId);
        } catch {
            /* Pointer capture is best-effort; the window release listeners still end the press. */
        }

        const state: ActivePress = {
            pointerId: event.pointerId,
            startedAt: performance.now(),
            timer: 0,
            long: false,
        };
        state.timer = window.setTimeout(() => {
            state.timer = 0;
            state.long = true;
        }, HINT_LONG_PRESS_MS);
        press = state;
        session.pressHint(toValue(key));
        window.addEventListener('pointerup', onPointerUp, true);
        window.addEventListener('pointercancel', onPointerCancel, true);
    }

    function endPress(event: PointerEvent, cancelled: boolean): void {
        if (event.pointerType !== 'touch' || press === null) return;
        if (press.pointerId !== event.pointerId) return;
        const state = press;
        press = null;
        clearTimer(state);
        releaseEndListeners();

        if (cancelled) {
            session.releaseHint();
            session.hoverHint(null);
            return;
        }

        const held = state.long || performance.now() - state.startedAt >= HINT_LONG_PRESS_MS;
        if (held) armSuppressedClick();
        session.releaseHint();
    }

    function onPointerUp(event: PointerEvent): void {
        endPress(event, false);
    }

    function onPointerCancel(event: PointerEvent): void {
        endPress(event, true);
    }

    onBeforeUnmount(() => {
        if (press === null) return;
        clearTimer(press);
        press = null;
        releaseEndListeners();
        session.releaseHint();
        session.hoverHint(null);
    });

    return {
        pointerenter: onPointerEnter,
        pointerleave: onPointerLeave,
        focusin: onFocusIn,
        focusout: onFocusOut,
        pointerdown: onPointerDown,
        pointerup: onPointerUp,
        pointercancel: onPointerCancel,
    };
}
