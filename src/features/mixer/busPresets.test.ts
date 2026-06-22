import { describe, expect, it } from 'vitest'
import {
  BUILT_IN_BUS_PRESETS,
  createUserBusPresetFromChannel,
  loadUserBusPresets,
  persistUserBusPresets,
} from './busPresets'
import { createMixerAuxBusChannel, createMixerInsertSlot } from './types'

class MemoryStorage {
  values = new Map<string, string>()

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }
}

describe('bus presets', () => {
  it('ships musical factory presets', () => {
    expect(BUILT_IN_BUS_PRESETS.map((preset) => preset.name)).toEqual([
      'Hall Reverb',
      'Slap Delay',
      'Drum Smash',
      'Vocal Space',
    ])
    expect(BUILT_IN_BUS_PRESETS[0].inserts[0]).toMatchObject({
      effectType: 'reverb',
      params: { decay: 3.8, wet: 0.65 },
    })
  })

  it('persists user bus presets in browser storage', () => {
    const storage = new MemoryStorage()
    const bus = {
      ...createMixerAuxBusChannel('aux-room', 'Room', '#dbb8ff'),
      outputChannelId: 'aux-delay',
      inserts: [
        {
          ...createMixerInsertSlot('aux-room-insert-1', 'reverb'),
          params: { decay: 2.8, wet: 0.5 },
          enabled: false,
        },
      ],
    }
    const preset = createUserBusPresetFromChannel(bus, 'Room Verb', 'preset-room')

    persistUserBusPresets([preset], storage)

    expect(loadUserBusPresets(storage)).toEqual([
      {
        id: 'preset-room',
        name: 'Room Verb',
        color: '#dbb8ff',
        outputChannelId: 'aux-delay',
        userCreated: true,
        inserts: [
          {
            effectType: 'reverb',
            params: { decay: 2.8, wet: 0.5 },
            enabled: false,
          },
        ],
      },
    ])
  })

  it('clears corrupt preset storage', () => {
    const storage = new MemoryStorage()
    storage.setItem('waveforge.busPresets.v1', '{nope')

    expect(loadUserBusPresets(storage)).toEqual([])
    expect(storage.getItem('waveforge.busPresets.v1')).toBeNull()
  })
})
