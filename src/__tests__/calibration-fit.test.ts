/**
 * @file calibration-fit.test.ts
 * @description Design decision 13: the arena is fitted above the L/R calibration bar
 * only when the bar actually covers it. The reference viewport (19–20 px overlap) and
 * every taller viewport must stay untouched; the fix lives in one tiny module so the
 * geometry rules are unit-testable without a browser.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CALIBRATION_FIT_GAP,
    CALIBRATION_FIT_MIN,
    CALIBRATION_FIT_TRIGGER,
    createCalibrationFit,
} from '../ui/calibration-fit';

interface Box {
    top: number;
    bottom: number;
    width: number;
}

const stubBox = (element: Element, box: Box): void => {
    element.getBoundingClientRect = () =>
        ({
            top: box.top,
            bottom: box.bottom,
            width: box.width,
            height: box.bottom - box.top,
            left: 0,
            right: box.width,
            x: 0,
            y: box.top,
            toJSON: () => ({}),
        }) as DOMRect;
};

interface Fixture {
    arena: HTMLElement;
    workspace: HTMLElement;
    sheet: HTMLElement;
}

/** Builds the three nodes the fit reads, with explicit boxes. */
function layout(options: {
    arenaBottom: number;
    arenaWidth: number;
    sheetTop: number;
    workspaceTop?: number;
    open?: boolean;
}): Fixture {
    const open = options.open ?? true;
    document.body.innerHTML = `
        <main id="workspace"><div id="container"></div></main>
        <div id="settings-modal" class="modal modal-open${open ? ' calibration-mode' : ''}">
            <div class="modal-content"></div>
        </div>`;

    const arena = document.getElementById('container') as HTMLElement;
    const workspace = document.getElementById('workspace') as HTMLElement;
    const sheet = document.querySelector('#settings-modal .modal-content') as HTMLElement;

    stubBox(arena, { top: options.arenaBottom - options.arenaWidth, bottom: options.arenaBottom, width: options.arenaWidth });
    stubBox(workspace, { top: options.workspaceTop ?? 93, bottom: 555, width: 574 });
    stubBox(sheet, { top: options.sheetTop, bottom: options.sheetTop + 341, width: 640 });

    return { arena, workspace, sheet };
}

describe('calibration arena fit', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('leaves the reference overlap of 19 px untouched', () => {
        const { arena } = layout({ arenaBottom: 568, arenaWidth: 420, sheetTop: 549 });
        const onResize = vi.fn();

        createCalibrationFit(onResize).sync();

        expect(arena.style.width).toBe('');
        expect(arena.style.height).toBe('');
        expect(arena.style.alignSelf).toBe('');
        expect(onResize).not.toHaveBeenCalled();
    });

    it('fits the arena above the sheet on a short viewport', () => {
        // 1280×820: workspace 93, sheet 469, natural arena 400 with a 55 px overlap.
        const { arena } = layout({ arenaBottom: 524, arenaWidth: 400, sheetTop: 469 });
        const onResize = vi.fn();

        createCalibrationFit(onResize).sync();

        const available = 469 - 93 - CALIBRATION_FIT_GAP; // 360
        expect(arena.style.width).toBe(`${available}px`);
        expect(arena.style.height).toBe(`${available}px`);
        expect(arena.style.alignSelf).toBe('flex-start');
        // The arena top moved to the workspace top, so the bar has 16 px of air.
        expect(93 + available).toBe(469 - CALIBRATION_FIT_GAP);
        expect(onResize).toHaveBeenCalledTimes(1);
    });

    it('treats the threshold itself as the reference and does nothing', () => {
        const { arena } = layout({ arenaBottom: 549 + CALIBRATION_FIT_TRIGGER, arenaWidth: 420, sheetTop: 549 });
        const onResize = vi.fn();

        createCalibrationFit(onResize).sync();

        expect(arena.style.width).toBe('');
        expect(onResize).not.toHaveBeenCalled();
    });

    it('never grows the arena past its natural size on a borderline overlap', () => {
        // Overlap 25 px but the gap formula would ask for 429 px.
        const { arena } = layout({ arenaBottom: 563, arenaWidth: 420, sheetTop: 538 });

        createCalibrationFit(vi.fn()).sync();

        expect(arena.style.width).toBe('420px');
        expect(arena.style.alignSelf).toBe('flex-start');
    });

    it('keeps a readable floor when the bar leaves less than 140 px', () => {
        const { arena } = layout({ arenaBottom: 500, arenaWidth: 400, sheetTop: 200 });

        createCalibrationFit(vi.fn()).sync();

        expect(arena.style.width).toBe(`${CALIBRATION_FIT_MIN}px`);
        expect(arena.style.height).toBe(`${CALIBRATION_FIT_MIN}px`);
    });

    it('does nothing while the L/R test is closed, even if an overlap exists', () => {
        const { arena } = layout({ arenaBottom: 524, arenaWidth: 400, sheetTop: 469, open: false });
        const onResize = vi.fn();

        createCalibrationFit(onResize).sync();

        expect(arena.style.width).toBe('');
        expect(onResize).not.toHaveBeenCalled();
    });

    it('recomputes from the natural box on every sync', () => {
        const { arena, sheet } = layout({ arenaBottom: 524, arenaWidth: 400, sheetTop: 469 });
        const onResize = vi.fn();
        const fit = createCalibrationFit(onResize);

        fit.sync();
        expect(arena.style.width).toBe('360px');

        // The viewport grows back: the same node now has the reference overlap.
        stubBox(arena, { top: 148, bottom: 568, width: 420 });
        stubBox(sheet, { top: 549, bottom: 890, width: 640 });
        fit.sync();

        expect(arena.style.width).toBe('');
        expect(arena.style.height).toBe('');
        expect(arena.style.alignSelf).toBe('');
        expect(onResize).toHaveBeenCalledTimes(2);
    });

    it('drops the fit on clear and only resizes when something was applied', () => {
        const { arena } = layout({ arenaBottom: 524, arenaWidth: 400, sheetTop: 469 });
        const onResize = vi.fn();
        const fit = createCalibrationFit(onResize);

        fit.sync();
        fit.clear();
        expect(arena.style.width).toBe('');
        expect(arena.style.alignSelf).toBe('');
        expect(onResize).toHaveBeenCalledTimes(2);

        fit.clear();
        expect(onResize).toHaveBeenCalledTimes(2);
    });
});
