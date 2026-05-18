import { describe, expect, it } from 'vitest'
import { isEditableTransportShortcutTarget } from './transportShortcuts'

describe('transport shortcuts', () => {
  it('ignores Space shortcuts in editable fields', () => {
    expect(isEditableTransportShortcutTarget(document.createElement('input'))).toBe(true)
    expect(isEditableTransportShortcutTarget(document.createElement('textarea'))).toBe(true)
    expect(isEditableTransportShortcutTarget(document.createElement('select'))).toBe(true)
  })

  it('allows Space shortcuts on regular controls', () => {
    expect(isEditableTransportShortcutTarget(document.createElement('button'))).toBe(false)
    expect(isEditableTransportShortcutTarget(document.createElement('div'))).toBe(false)
  })

  it('ignores Space shortcuts in contenteditable elements', () => {
    const element = document.createElement('div')
    element.contentEditable = 'true'

    expect(isEditableTransportShortcutTarget(element)).toBe(true)
  })
})
