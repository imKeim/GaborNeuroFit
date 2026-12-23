/**
 * @file hud-model.test.ts
 * @description Truth table for control availability. These tests are the answer to
 * "why is the button grey": if behaviour changes, one of them fails.
 */

import { describe, it, expect } from 'vitest';
import { buildHudModel, type HudInput } from '../core/hud/hud-model';
import { HUD_LABELS } from '../core/hud/labels';
import { sessionGate } from '../core/session/session-gate';

const base: HudInput = {
    mode: 'gabor',
    phase: 'idle',
    session: { score: 0, total: 0, gate: 'running' },
    staticStimulus: false,
    overlayOpen: false,
};

describe('HUD primary button', () => {
    it('offers Start on a fresh session and Next after the first trial', () => {
        expect(buildHudModel(base).primary).toMatchObject({ labelKey: HUD_LABELS.startFlash, disabled: false });
        expect(buildHudModel({ ...base, session: { ...base.session, total: 3 } }).primary.labelKey).toBe(
            HUD_LABELS.nextFlash
        );
    });

    it('offers Re-Flash while awaiting an answer', () => {
        expect(buildHudModel({ ...base, phase: 'awaiting' }).primary).toMatchObject({
            labelKey: HUD_LABELS.reflash,
            disabled: false,
        });
    });

    it('is disabled during the auto-advance countdown', () => {
        expect(buildHudModel({ ...base, phase: 'advancing' }).primary.disabled).toBe(true);
    });

    it('is disabled during cueing, exposure and feedback', () => {
        for (const phase of ['cueing', 'exposing', 'feedback'] as const) {
            expect(buildHudModel({ ...base, phase }).primary.disabled).toBe(true);
        }
    });

    it('is disabled in static mode while the stimulus waits for an answer', () => {
        expect(buildHudModel({ ...base, phase: 'awaiting', staticStimulus: true }).primary.disabled).toBe(true);
    });

    it('names the running flash in every active flash phase', () => {
        for (const phase of ['cueing', 'exposing', 'feedback', 'advancing'] as const) {
            expect(buildHudModel({ ...base, phase }).primary).toMatchObject({
                labelKey: HUD_LABELS.flashRunningBtn,
                disabled: true,
            });
        }
    });

    it('does not claim progress for a paused flash', () => {
        const paused = { ...base.session, gate: 'paused' as const, total: 2 };
        expect(buildHudModel({ ...base, phase: 'advancing', session: paused }).primary.labelKey).toBe(
            HUD_LABELS.nextFlash
        );
        expect(buildHudModel({ ...base, phase: 'awaiting', session: paused }).primary.labelKey).toBe(
            HUD_LABELS.reflash
        );
    });

    it('shows Reset Session and enables it when the session is completed', () => {
        const model = buildHudModel({
            ...base,
            session: { ...base.session, gate: 'completed' },
        });
        expect(model.primary).toMatchObject({ labelKey: HUD_LABELS.resetSession, disabled: false });
    });

    it('treats a block that is both completed and paused as completed', () => {
        const gate = sessionGate({ completed: true, paused: true });
        expect(gate).toBe('completed');
        const model = buildHudModel({ ...base, session: { ...base.session, gate } });
        expect(model.primary).toMatchObject({ labelKey: HUD_LABELS.resetSession, disabled: false });
        expect([model.left.disabled, model.mute.disabled, model.pause.disabled]).toEqual([true, true, true]);
    });

    it('blocks every arena control while an overlay is open', () => {
        const model = buildHudModel({ ...base, overlayOpen: true });
        expect([model.primary.disabled, model.left.disabled, model.reset.disabled, model.pause.disabled]).toEqual([
            true,
            true,
            true,
            true,
        ]);
    });

    it('uses stereogram wording for RDS', () => {
        expect(buildHudModel({ ...base, mode: 'rds' }).primary.labelKey).toBe(HUD_LABELS.startStereogram);
        expect(
            buildHudModel({ ...base, mode: 'rds', session: { ...base.session, total: 2 } }).primary.labelKey
        ).toBe(HUD_LABELS.nextStereogram);
        expect(buildHudModel({ ...base, mode: 'rds', phase: 'awaiting' }).primary.disabled).toBe(true);
    });

    it('names the running stereogram in every active RDS phase', () => {
        for (const phase of ['cueing', 'awaiting', 'feedback', 'advancing'] as const) {
            expect(buildHudModel({ ...base, mode: 'rds', phase }).primary).toMatchObject({
                labelKey: HUD_LABELS.rdsRunningBtn,
                disabled: true,
            });
        }
    });

    it('keeps idle RDS wording before the first answer and after it', () => {
        expect(buildHudModel({ ...base, mode: 'rds' }).primary).toMatchObject({
            labelKey: HUD_LABELS.startStereogram,
            disabled: false,
        });
        expect(
            buildHudModel({ ...base, mode: 'rds', session: { ...base.session, total: 1 } }).primary
        ).toMatchObject({ labelKey: HUD_LABELS.nextStereogram, disabled: false });
    });

    it('does not claim progress for a paused stereogram', () => {
        const paused = { ...base.session, gate: 'paused' as const };
        const beforeFirst = buildHudModel({ ...base, mode: 'rds', phase: 'awaiting', session: paused });
        expect(beforeFirst.primary).toMatchObject({ labelKey: HUD_LABELS.startStereogram, disabled: true });
        const afterFirst = buildHudModel({
            ...base,
            mode: 'rds',
            phase: 'awaiting',
            session: { ...paused, total: 1 },
        });
        expect(afterFirst.primary).toMatchObject({ labelKey: HUD_LABELS.nextStereogram, disabled: true });
    });

    it('keeps Reset Session as the RDS priority when completed', () => {
        const model = buildHudModel({
            ...base,
            mode: 'rds',
            phase: 'awaiting',
            session: { ...base.session, gate: 'completed', total: 1 },
        });
        expect(model.primary).toMatchObject({ labelKey: HUD_LABELS.resetSession, disabled: false });
    });

    it('follows the Synoptophore phase', () => {
        expect(buildHudModel({ ...base, mode: 'synoptophore' }).primary.labelKey).toBe(HUD_LABELS.startAlignment);
        expect(buildHudModel({ ...base, mode: 'synoptophore', phase: 'aligning' }).primary.labelKey).toBe(
            HUD_LABELS.lockFusion
        );
        expect(buildHudModel({ ...base, mode: 'synoptophore', phase: 'pulling' }).primary.labelKey).toBe(
            HUD_LABELS.slipReset
        );
    });
});

describe('HUD direction and reset buttons', () => {
    it('allows answers only while awaiting', () => {
        expect(buildHudModel({ ...base, phase: 'awaiting' }).left.disabled).toBe(false);
        expect(buildHudModel({ ...base, phase: 'idle' }).left.disabled).toBe(true);
        expect(buildHudModel({ ...base, phase: 'feedback' }).right.disabled).toBe(true);
    });

    it('hides direction buttons in Synoptophore and shows Reset instead', () => {
        const model = buildHudModel({ ...base, mode: 'synoptophore', phase: 'aligning' });
        expect([model.left.visible, model.right.visible, model.reset.visible]).toEqual([false, false, true]);
        expect(model.reset.disabled).toBe(false);
    });

    it('disables reset outside alignment, on pause and after completion', () => {
        const aligning: HudInput = { ...base, mode: 'synoptophore', phase: 'aligning' };
        expect(buildHudModel(aligning).reset.disabled).toBe(false);
        expect(buildHudModel({ ...aligning, phase: 'idle' }).reset.disabled).toBe(true);
        expect(buildHudModel({ ...aligning, phase: 'pulling' }).reset.disabled).toBe(true);
        // The gate refuses the move while paused; a bright arrow would lie about it.
        expect(buildHudModel({ ...aligning, session: { ...aligning.session, gate: 'paused' } }).reset.disabled).toBe(true);
        expect(buildHudModel({ ...aligning, session: { ...aligning.session, gate: 'completed' } }).reset.disabled).toBe(true);
        expect(buildHudModel({ ...aligning, overlayOpen: true }).reset.disabled).toBe(true);
    });
});

describe('HUD system buttons', () => {
    it('refuses pause during time-critical phases', () => {
        expect(buildHudModel({ ...base, phase: 'exposing' }).pause.disabled).toBe(true);
        expect(buildHudModel({ ...base, phase: 'awaiting' }).pause.disabled).toBe(false);
        expect(buildHudModel({ ...base, phase: 'advancing' }).pause.disabled).toBe(false);
    });

    it('holds the RDS onset lock through the first part of awaiting', () => {
        const held = buildHudModel({ ...base, mode: 'rds', phase: 'awaiting', rdsOnsetLocked: true });
        expect([held.pause.disabled, held.settings.disabled, held.stats.disabled, held.info.disabled]).toEqual([
            true,
            true,
            true,
            true,
        ]);
        const released = buildHudModel({ ...base, mode: 'rds', phase: 'awaiting', rdsOnsetLocked: false });
        expect([
            released.pause.disabled,
            released.settings.disabled,
            released.stats.disabled,
            released.info.disabled,
        ]).toEqual([false, false, false, false]);
    });

    it('refuses pause while the vergence pull is active', () => {
        expect(buildHudModel({ ...base, mode: 'synoptophore', phase: 'pulling' }).pause.disabled).toBe(true);
    });

    it('offers Resume while paused', () => {
        const model = buildHudModel({ ...base, session: { ...base.session, gate: 'paused' } });
        expect(model.pause).toMatchObject({ labelKey: HUD_LABELS.resume, disabled: false });
        expect(model.primary.disabled).toBe(true);
    });

    it('disables settings, stats and info mid-exposure', () => {
        const model = buildHudModel({ ...base, phase: 'exposing' });
        expect([model.settings.disabled, model.stats.disabled, model.info.disabled]).toEqual([true, true, true]);
    });

    it('disables mute once the session is completed', () => {
        const model = buildHudModel({ ...base, session: { ...base.session, gate: 'completed' } });
        expect(model.mute.disabled).toBe(true);
    });
});
