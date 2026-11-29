import { describe, expect, it } from 'vitest'
import { pillActive, presetActive, visibleInMode } from '../ui/settings/pills'

describe('settings pill predicates', () => {
  it('keeps every pill inert until the sheet has been hydrated', () => {
    expect(pillActive(false, 1, '1')).toBe(false)
    expect(pillActive(true, 1, '1')).toBe(true)
    expect(pillActive(true, true, 'true')).toBe(true)
    expect(pillActive(true, 2, '1')).toBe(false)
  })

  it('ships the Patching card active in the closed sheet', () => {
    expect(presetActive(false, 'custom', 'occlusion')).toBe(true)
    expect(presetActive(false, 'custom', 'binocular')).toBe(false)
    expect(presetActive(true, 'custom', 'custom')).toBe(true)
  })

  it('filters a row by the comma separated data-visible-in list', () => {
    expect(visibleInMode('gabor', 'gabor,synoptophore')).toBe(true)
    expect(visibleInMode('rds', 'gabor,synoptophore')).toBe(false)
  })
})
