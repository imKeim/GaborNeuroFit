/**
 * @file labels.ts
 * @description Translation keys used by the HUD model. Keeping them in one place
 * makes the interface untranslatable only by breaking a test, not by forgetting a
 * literal.
 */

export const HUD_LABELS = {
    startFlash: 'btn.startFlash',
    nextFlash: 'btn.nextFlash',
    reflash: 'btn.reflash',
    resetSession: 'btn.resetSession',
    startStereogram: 'btn.startStereogram',
    nextStereogram: 'btn.nextStereogram',
    startAlignment: 'btn.startAlignment',
    lockFusion: 'btn.lockFusion',
    slipReset: 'btn.slipReset',
    left: 'btn.left',
    right: 'btn.right',
    reset: 'btn.reset',
    pause: 'btn.pause',
    mute: 'btn.mute',
    settings: 'btn.settings',
    stats: 'btn.stats',
    info: 'btn.info',
    resume: 'btn.resume',
} as const;

export type HudLabelKey = (typeof HUD_LABELS)[keyof typeof HUD_LABELS];

