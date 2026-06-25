import { describe, expect, it } from 'vitest'
import { createDrumTrack, createFolderTrack, createTrack } from './types'

describe('timeline instrument ids', () => {
  it('stores canonical instrument ids on new MIDI and drum tracks', () => {
    expect(createTrack('midi-1', 'Keys', 'midi').instrumentId).toBe('simple-synth')
    expect(createDrumTrack('drums-1', 'Drums').instrumentId).toBe('drum-kit')
  })

  it('does not assign an instrument id to folder tracks', () => {
    expect(createFolderTrack('folder-1').instrumentId).toBeUndefined()
  })
})
