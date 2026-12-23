/**
 * @file hud-model.ts
 * @description The single source of truth for control availability. Given the mode,
 * phase and session flags, it answers every "why is this button grey" question.
 *
 * No framework, no i18n, no DOM: it returns translation keys and booleans. The
 * interface only renders the result.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { AppMode } from '../types/clinical';
import type { TrialPhase } from '../types/runtime';
import type { SessionGate } from '../session/session-gate';
import { HUD_LABELS } from './labels';

export interface HudSessionFlags {
    readonly score: number;
    readonly total: number;
    /** Derived lifecycle gate; never recombine the raw flags here. */
    readonly gate: SessionGate;
}

export interface HudInput {
    readonly mode: AppMode;
    readonly phase: TrialPhase;
    readonly session: HudSessionFlags;
    /** The stimulus stays on screen until answered (static or 10 Hz flicker). */
    readonly staticStimulus: boolean;
    /** A modal or calibration overlay owns the screen. */
    readonly overlayOpen: boolean;
    /** RDS onset hold: the cue lock stays down while the new patch settles. */
    readonly rdsOnsetLocked?: boolean;
}

export interface HudButton {
    readonly labelKey: string;
    readonly disabled: boolean;
    readonly visible: boolean;
}

export interface HudModel {
    readonly primary: HudButton;
    readonly left: HudButton;
    readonly right: HudButton;
    readonly reset: HudButton;
    readonly pause: HudButton;
    readonly mute: HudButton;
    readonly settings: HudButton;
    readonly stats: HudButton;
    readonly info: HudButton;
    readonly hintKey: string | null;
}

const button = (labelKey: string, disabled: boolean, visible = true): HudButton => ({ labelKey, disabled, visible });

/**
 * Phases where a trial owns the arena. The primary button names the progress instead
 * of offering it, and stays disabled — one rule for both stimuli, so the wording
 * cannot drift apart again.
 */
function trialInProgress(mode: AppMode, phase: TrialPhase): boolean {
    if (mode === 'rds') return phase !== 'idle';
    return phase === 'cueing' || phase === 'exposing' || phase === 'feedback' || phase === 'advancing';
}

/** Pause is structurally refused during time-critical visual phases. */
function pauseBlockedByPhase(input: HudInput): boolean {
    if (input.mode === 'gabor') {
        return input.phase === 'cueing' || input.phase === 'exposing' || input.phase === 'feedback';
    }
    if (input.mode === 'rds') {
        return (
            input.phase === 'cueing' ||
            input.phase === 'feedback' ||
            (input.phase === 'awaiting' && input.rdsOnsetLocked === true)
        );
    }
    return input.phase === 'pulling';
}

function primaryLabel(input: HudInput): string {
    const { mode, phase, session } = input;

    if (session.gate === 'completed') return HUD_LABELS.resetSession;

    if (mode === 'synoptophore') {
        if (phase === 'aligning') return HUD_LABELS.lockFusion;
        if (phase === 'pulling') return HUD_LABELS.slipReset;
        return HUD_LABELS.startAlignment;
    }

    if (mode === 'rds') {
        // A manual pause is not a running trial: only `running` may claim progress.
        if (session.gate === 'running' && trialInProgress(mode, phase)) return HUD_LABELS.rdsRunningBtn;
        return session.total > 0 ? HUD_LABELS.nextStereogram : HUD_LABELS.startStereogram;
    }

    // Same contract as the stereogram: a flash that is already running cannot be started.
    if (session.gate === 'running' && trialInProgress(mode, phase)) return HUD_LABELS.flashRunningBtn;
    if (phase === 'awaiting') return HUD_LABELS.reflash;
    return session.total > 0 ? HUD_LABELS.nextFlash : HUD_LABELS.startFlash;
}

function primaryDisabled(input: HudInput): boolean {
    const { mode, phase, session, overlayOpen, staticStimulus } = input;

    if (session.gate === 'completed') return overlayOpen;
    if (session.gate === 'paused' || overlayOpen) return true;

    if (mode === 'synoptophore') return false;

    // Both stimuli: a live trial owns the button; awaiting waits for the answer.
    if (trialInProgress(mode, phase)) return true;
    if (phase === 'awaiting') return staticStimulus;
    return false;
}

function directionDisabled(input: HudInput): boolean {
    const { session, overlayOpen, phase } = input;
    if (session.gate !== 'running' || overlayOpen) return true;
    return phase !== 'awaiting';
}

export function buildHudModel(input: HudInput): HudModel {
    const { mode, phase, session, overlayOpen } = input;
    const locked = session.gate === 'completed' || overlayOpen;
    const directionVisible = mode !== 'synoptophore';

    const directionState = directionDisabled(input);

    return {
        primary: button(primaryLabel(input), primaryDisabled(input)),
        left: button(HUD_LABELS.left, directionState || !directionVisible, directionVisible),
        right: button(HUD_LABELS.right, directionState || !directionVisible, directionVisible),
        reset: button(HUD_LABELS.reset, locked || session.gate !== 'running' || phase !== 'aligning', mode === 'synoptophore'),
        pause: button(
            session.gate === 'paused' ? HUD_LABELS.resume : HUD_LABELS.pause,
            locked || pauseBlockedByPhase(input)
        ),
        mute: button(HUD_LABELS.mute, session.gate === 'completed'),
        settings: button(HUD_LABELS.settings, locked || pauseBlockedByPhase(input)),
        stats: button(HUD_LABELS.stats, locked || pauseBlockedByPhase(input)),
        info: button(HUD_LABELS.info, locked || pauseBlockedByPhase(input)),
        hintKey: null,
    };
}

