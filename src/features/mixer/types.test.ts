import { describe, expect, it } from 'vitest'
import {
  createMixerAuxBusChannel,
  createMixerInsertSlot,
  createMixerMasterChannel,
  createMixerSend,
  createMixerState,
  createMixerTrackChannel,
} from './types'

describe('mixer types', () => {
  it('creates a track channel with safe defaults', () => {
    const channel = createMixerTrackChannel('channel-1', 'track-1', 'Lead', '#99c9ff')

    expect(channel).toEqual({
      id: 'channel-1',
      trackId: 'track-1',
      name: 'Lead',
      color: '#99c9ff',
      volumeDb: 0,
      pan: 0,
      muted: false,
      soloed: false,
      armed: false,
      outputChannelId: 'master',
      inputLevel: 0,
      outputLevel: 0,
      sends: [],
      inserts: [],
    })
  })

  it('creates a master channel with safe defaults', () => {
    const channel = createMixerMasterChannel('master')

    expect(channel).toEqual({
      id: 'master',
      name: 'Master',
      volumeDb: 0,
      muted: false,
      outputLevel: 0,
      inserts: [],
    })
  })

  it('creates an aux bus channel with safe defaults', () => {
    const channel = createMixerAuxBusChannel('aux-reverb', 'Reverb')

    expect(channel).toEqual({
      id: 'aux-reverb',
      name: 'Reverb',
      color: '#858591',
      outputChannelId: 'master',
      volumeDb: 0,
      muted: false,
      soloed: false,
      outputLevel: 0,
      inserts: [],
    })
  })

  it('creates sends and insert slots with safe defaults', () => {
    expect(createMixerSend('send-1', 'master')).toEqual({
      id: 'send-1',
      destinationChannelId: 'master',
      level: 0,
      muted: false,
      mode: 'post',
    })

    expect(createMixerSend('send-2', 'aux-delay', 'pre')).toEqual({
      id: 'send-2',
      destinationChannelId: 'aux-delay',
      level: 0,
      muted: false,
      mode: 'pre',
    })

    expect(createMixerInsertSlot('insert-1')).toEqual({
      id: 'insert-1',
      effectType: null,
      params: {},
      enabled: true,
    })
  })

  it('creates mixer state with an empty track channel list', () => {
    const state = createMixerState('master')

    expect(state.trackChannels).toHaveLength(0)
    expect(state.auxBusChannels).toHaveLength(0)
    expect(state.masterChannel.id).toBe('master')
    expect(state.masterChannel.volumeDb).toBe(0)
  })
})
