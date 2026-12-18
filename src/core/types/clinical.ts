/**
 * @file clinical.ts
 * @description Domain primitives shared by every layer. Single source of truth for
 * clinical vocabulary: training modes, eye sides, presets, exposure modes and
 * vergence phases. Contains no runtime state and no framework imports.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

/**
 * Active visual training mode.
 *
 * @clinical
 * - 'gabor': contrast threshold learning, simple cells of V1.
 * - 'synoptophore': orthoptic vergence loop, extraocular rectus muscles.
 * - 'rds': random dot stereogram depth decoding, binocular disparity in V2.
 */
export type AppMode = 'gabor' | 'synoptophore' | 'rds';

/** Lateral anatomical eye selection used for dichoptic routing. */
export type EyeSide = 'left' | 'right';

/**
 * Gabor training preset.
 *
 * @clinical
 * - 'occlusion': monocular patching of the dominant eye.
 * - 'binocular': dichoptic contrast balancing with active binocular integration.
 * - 'flicker': 10 Hz counter-phase stimulation bypassing interocular suppression.
 * - 'peripheral': parafoveal eccentric stimulation.
 * - 'blitz': 100 ms exposure to stimulate fast feedforward pathways.
 * - 'custom': manual parameter control.
 */
export type GaborPreset = 'occlusion' | 'blitz' | 'binocular' | 'flicker' | 'peripheral' | 'custom';

/**
 * Stimulus exposure duration.
 *
 * @clinical Saccades need roughly 200 ms to plan and execute. Exposures shorter
 * than that prevent the patient from shifting gaze to a non-suppressed retinal
 * point, forcing foveal orientation resolution.
 */
export type FlashDurationMode = 'adaptive' | '100' | '200' | '350';

/** Spatial configuration of flanking bars around the Gabor target. */
export type CrowdingMode = 'vertical' | 'horizontal' | 'all';

/**
 * Motor vergence phase of the digital synoptophore.
 *
 * @clinical
 * - 'idle': resting curtain, muscular relaxation.
 * - 'align': sensory fusion, the patient aligns targets to the subjective squint angle.
 * - 'pulling': motor vergence, targets are pulled toward the geometric center.
 */
export type SynopState = 'idle' | 'align' | 'pulling';

/** Geometry of the central fusion anchors. */
export type SynopTargetType = 'ring-dot' | 'cross-square';

/** Smooth pursuit speed profiles for the floating RDS target. */
export type RdsFloatSpeed = 'slow' | 'medium' | 'fast';

/** Interface language. */
export type Language = 'en' | 'ru';
