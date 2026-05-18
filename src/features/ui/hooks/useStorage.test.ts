import { describe, expect, it } from 'vitest'
import { parseProjectJson } from './useStorage'

describe('parseProjectJson', () => {
  it('throws a clear error for invalid JSON', () => {
    expect(() => parseProjectJson('{')).toThrow(
      'Failed to parse project file. Make sure it is a valid WaveForge JSON file.'
    )
  })

  it('throws a clear error for invalid project shape', () => {
    expect(() => parseProjectJson(JSON.stringify({ name: 'No Timeline' }))).toThrow(
      'Invalid project file: missing timeline data.'
    )
  })
})
