/**
 * @file labels.ts
 * @description Translation keys used by the HUD model. Reuses the established flat
 * keys so the new interface and the legacy dictionary cannot drift apart.
 */

export const HUD_LABELS = {
    startFlash: 'startBtn',
    nextFlash: 'nextBtn',
    flashRunningBtn: 'flashRunningBtn',
    reflash: 'reflashBtn',
    resetSession: 'btnResetSession',
    startStereogram: 'rdsStartBtn',
    nextStereogram: 'rdsNextBtn',
    rdsRunningBtn: 'rdsRunningBtn',
    startAlignment: 'synopStartBtn',
    lockFusion: 'btnSynopLock',
    slipReset: 'btnSynopBreak',
    left: 'leftBtn',
    right: 'rightBtn',
    reset: 'resetBtn',
    pause: 'btnPausePause',
    resume: 'btnPausePlay',
    mute: 'btnMuteOff',
    settings: 'ariaSettings',
    stats: 'ariaStats',
    info: 'ariaInfo',
} as const;

export type HudLabelKey = (typeof HUD_LABELS)[keyof typeof HUD_LABELS];
