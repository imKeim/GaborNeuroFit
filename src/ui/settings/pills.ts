import type { GaborPreset } from '../../core/types/clinical'

/** Active pill of the reference build: `data-value === String(currentValue)`. */
export function pillActive(hydrated: boolean, current: string | number | boolean, value: string): boolean {
  return hydrated && String(current) === value
}

export function presetActive(hydrated: boolean, stored: GaborPreset, preset: GaborPreset): boolean {
  return hydrated ? stored === preset : preset === 'occlusion'
}

/** `data-visible-in` filter of `main:src/controller/settings.ts`. */
export function visibleInMode(mode: string, modes: string): boolean {
  return modes.split(',').includes(mode)
}
