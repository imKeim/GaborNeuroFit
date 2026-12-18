import { useSession, type SettingsWriteOptions } from '../../app/useSession'
import { resolveConflicts, type SettingTrigger } from '../../core/settings/conflicts'
import { detectPreset } from '../../core/settings/presets'
import type { SettingsV2 } from '../../core/settings/schema'

export interface SettingsEditorApi {
  update(next: SettingsV2, options?: SettingsWriteOptions): void
  setSystem(patch: Partial<SettingsV2['system']>): void
  setGabor(patch: Partial<SettingsV2['gabor']>, trigger?: SettingTrigger): void
  setCrowding(patch: Partial<SettingsV2['gabor']['crowding']>, trigger?: SettingTrigger): void
  setSynop(patch: Partial<SettingsV2['synop']>, trigger?: SettingTrigger): void
  setRds(patch: Partial<SettingsV2['rds']>, trigger?: SettingTrigger): void
  setHardware(patch: Partial<SettingsV2['hardware']>, trigger?: SettingTrigger): void
}

/**
 * The single write path of the settings sheet, shared by every section.
 * It keeps no state of its own, so each section may call it like `useSession()`.
 */
export function useSettingsEditor(): SettingsEditorApi {
  const session = useSession()
  const { settings, mode } = session

  function update(next: SettingsV2, options?: SettingsWriteOptions): void {
    session.updateSettings(next, options)
  }

  function setSystem(patch: Partial<SettingsV2['system']>): void {
    update({ ...settings.value, system: { ...settings.value.system, ...patch } })
  }

  /**
   * `main:src/controller/settings.ts → syncStateFromUI`: the touched control resolves
   * its conflicts first, then the preset is re-derived from the resolved flags. The
   * legacy guard is kept: a manual edit made inside `custom` never snaps back to a
   * template, because `main` only re-detects while `presetMode !== 'custom'`.
   */
  function withGaborChange(patch: Partial<SettingsV2['gabor']>, trigger: SettingTrigger): SettingsV2 {
    const patched: SettingsV2 = { ...settings.value, gabor: { ...settings.value.gabor, ...patch } }
    const resolved = resolveConflicts(patched, trigger)
    if (mode.value !== 'gabor' || resolved.gabor.preset === 'custom') return resolved
    return { ...resolved, gabor: { ...resolved.gabor, preset: detectPreset(resolved) } }
  }

  function setGabor(patch: Partial<SettingsV2['gabor']>, trigger: SettingTrigger = null): void {
    update(withGaborChange(patch, trigger))
  }

  /** The crowding block is a nested object, so its pills patch one field at a time. */
  function setCrowding(patch: Partial<SettingsV2['gabor']['crowding']>, trigger: SettingTrigger = null): void {
    setGabor({ crowding: { ...settings.value.gabor.crowding, ...patch } }, trigger)
  }

  /**
   * The synoptophore locks are the same class of exclusive pair, so they go through
   * the resolver too: the lock switched on last wins, everything else is copied.
   */
  function setSynop(patch: Partial<SettingsV2['synop']>, trigger: SettingTrigger = null): void {
    update(resolveConflicts({ ...settings.value, synop: { ...settings.value.synop, ...patch } }, trigger))
  }

  function setRds(patch: Partial<SettingsV2['rds']>, trigger: SettingTrigger = null): void {
    update(resolveConflicts({ ...settings.value, rds: { ...settings.value.rds, ...patch } }, trigger))
  }

  /**
   * The 3D group lives in `hardware`, but `main:src/controller/settings.ts` ran the
   * same conflict pass and preset re-detection for its pills as for the Gabor flags
   * (`syncStateFromUI`), so switching anaglyph off inside a 3D preset must move the
   * card.
   */
  function setHardware(patch: Partial<SettingsV2['hardware']>, trigger: SettingTrigger = null): void {
    const patched: SettingsV2 = { ...settings.value, hardware: { ...settings.value.hardware, ...patch } }
    const resolved = resolveConflicts(patched, trigger)
    if (mode.value !== 'gabor' || resolved.gabor.preset === 'custom') {
      update(resolved)
      return
    }
    update({ ...resolved, gabor: { ...resolved.gabor, preset: detectPreset(resolved) } })
  }

  return { update, setSystem, setGabor, setCrowding, setSynop, setRds, setHardware }
}
