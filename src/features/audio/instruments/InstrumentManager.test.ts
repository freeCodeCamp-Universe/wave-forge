import { describe, expect, it, vi } from 'vitest'
import {
  InstrumentManager,
  getInstrumentIdFromKind,
  getLegacyInstrumentKind,
  getTrackInstrumentId,
  instrumentManager,
} from './InstrumentManager'
import type { Instrument, InstrumentDefinition } from './types'

const createFakeInstrument = (): Instrument => ({
  id: 'lead',
  name: 'Lead',
  supportsSustainPedal: false,
  supportsVelocity: true,
  triggerNote: vi.fn(),
  releaseNote: vi.fn(),
  stopAll: vi.fn(),
  getDisplayName: () => 'Lead',
})

describe('InstrumentManager', () => {
  it('registers all modular instrument definitions', () => {
    expect(instrumentManager.getDefinitions().map((definition) => definition.id)).toEqual([
      'simple-synth',
      'drum-kit',
      'sampler',
      'electric-piano',
      'grand-piano',
      'bass',
      'organ',
      'strings',
      'lead',
      'pad',
    ])
  })

  it('maps legacy track instrument kinds to canonical instrument ids', () => {
    expect(getInstrumentIdFromKind('simple-synth')).toBe('simple-synth')
    expect(getInstrumentIdFromKind('sampler')).toBe('sampler')
    expect(getInstrumentIdFromKind('drumKit')).toBe('drum-kit')
    expect(getInstrumentIdFromKind(undefined)).toBe('simple-synth')
  })

  it('keeps a legacy kind fallback for save/load compatibility', () => {
    expect(getLegacyInstrumentKind('drum-kit')).toBe('drumKit')
    expect(getLegacyInstrumentKind('sampler')).toBe('sampler')
    expect(getLegacyInstrumentKind('pad')).toBe('simple-synth')
  })

  it('prefers track.instrumentId over legacy track.instrument.kind', () => {
    expect(
      getTrackInstrumentId({
        instrumentId: 'pad',
        instrument: { kind: 'drumKit', waveform: 'triangle', volume: 0.8 },
      })
    ).toBe('pad')
  })

  it('delegates instrument creation to the selected definition', () => {
    const createInstrument = vi.fn(() => createFakeInstrument())
    const definition: InstrumentDefinition = {
      id: 'lead',
      name: 'Lead',
      metadata: {
        id: 'lead',
        name: 'Lead',
        category: 'synth',
        description: 'Test lead',
        supportsSustainPedal: false,
        supportsVelocity: true,
        adsr: {
          attackSeconds: 0.01,
          decaySeconds: 0.05,
          sustainLevel: 0.8,
          releaseSeconds: 0.1,
        },
        presets: [],
      },
      createInstrument,
    }
    const manager = new InstrumentManager([definition])
    const context = {} as BaseAudioContext
    const output = {} as AudioNode

    expect(manager.createInstrument('lead', { context, output }).getDisplayName()).toBe('Lead')
    expect(createInstrument).toHaveBeenCalledWith({ context, output })
  })
})
