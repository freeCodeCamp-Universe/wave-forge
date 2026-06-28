import { describe, expect, it, vi } from 'vitest'
import {
  InstrumentManager,
  getInstrumentIdFromKind,
  getLegacyInstrumentKind,
  getTrackInstrumentId,
  instrumentManager,
  isRemovedSampledStringInstrumentId,
} from './InstrumentManager'
import type { Instrument, InstrumentDefinition } from './types'

const createFakeInstrument = (id = 'lead'): Instrument & { dispose: ReturnType<typeof vi.fn> } => ({
  id,
  name: id,
  supportsSustainPedal: false,
  supportsVelocity: true,
  triggerNote: vi.fn(),
  releaseNote: vi.fn(),
  stopAll: vi.fn(),
  getDisplayName: () => id,
  dispose: vi.fn(),
})

const createDefinition = (
  id = 'lead',
  createInstrument = vi.fn(() => createFakeInstrument(id))
): InstrumentDefinition => ({
  id,
  name: id,
  metadata: {
    id,
    name: id,
    category: 'synth',
    description: `Test ${id}`,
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

  it('treats removed sampled string ids as Simple Synth fallbacks', () => {
    expect(isRemovedSampledStringInstrumentId('sampled-violins')).toBe(true)
    expect(isRemovedSampledStringInstrumentId('string-ensemble')).toBe(true)
    expect(
      getTrackInstrumentId({
        instrumentId: 'sampled-violins',
        instrument: { kind: 'simple-synth', waveform: 'triangle', volume: 0.8 },
      })
    ).toBe('simple-synth')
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
    const definition = createDefinition('lead', createInstrument)
    const manager = new InstrumentManager([definition])
    const context = {} as BaseAudioContext
    const output = {} as AudioNode

    expect(manager.create('lead', { context, output }).getDisplayName()).toBe('lead')
    expect(createInstrument).toHaveBeenCalledWith({ context, output })
  })

  it('registers plugin-style definitions after construction', () => {
    const manager = new InstrumentManager([])
    const definition = createDefinition('plugin:pluck')

    manager.register(definition)

    expect(manager.get('plugin:pluck')).toBe(definition)
  })

  it('rejects duplicate registrations unless replacement is explicit', () => {
    const manager = new InstrumentManager([])
    const original = createDefinition('plugin:pluck')
    const replacement = createDefinition('plugin:pluck')

    manager.register(original)

    expect(() => manager.register(replacement)).toThrow(
      'Instrument "plugin:pluck" is already registered.'
    )

    manager.register(replacement, { replace: true })

    expect(manager.get('plugin:pluck')).toBe(replacement)
  })

  it('caches created instruments by cache key', () => {
    const createInstrument = vi.fn(() => createFakeInstrument('lead'))
    const manager = new InstrumentManager([createDefinition('lead', createInstrument)])
    const context = {} as BaseAudioContext
    const output = {} as AudioNode

    const first = manager.create('lead', { context, output, cacheKey: 'track-1' })
    const second = manager.create('lead', { context, output, cacheKey: 'track-1' })

    expect(second).toBe(first)
    expect(createInstrument).toHaveBeenCalledTimes(1)
  })

  it('disposes a cached instrument when the cache key changes instrument id', () => {
    const first = createFakeInstrument('lead')
    const second = createFakeInstrument('pad')
    const manager = new InstrumentManager([
      createDefinition(
        'lead',
        vi.fn(() => first)
      ),
      createDefinition(
        'pad',
        vi.fn(() => second)
      ),
    ])
    const context = {} as BaseAudioContext
    const output = {} as AudioNode

    manager.create('lead', { context, output, cacheKey: 'track-1' })
    expect(manager.create('pad', { context, output, cacheKey: 'track-1' })).toBe(second)

    expect(first.stopAll).toHaveBeenCalled()
    expect(first.dispose).toHaveBeenCalled()
  })

  it('disposes cached instruments by key or all at once', () => {
    const first = createFakeInstrument('lead')
    const second = createFakeInstrument('pad')
    const manager = new InstrumentManager([
      createDefinition(
        'lead',
        vi.fn(() => first)
      ),
      createDefinition(
        'pad',
        vi.fn(() => second)
      ),
    ])
    const context = {} as BaseAudioContext
    const output = {} as AudioNode

    manager.create('lead', { context, output, cacheKey: 'track-1' })
    manager.create('pad', { context, output, cacheKey: 'track-2' })
    manager.dispose('track-1')

    expect(first.stopAll).toHaveBeenCalled()
    expect(first.dispose).toHaveBeenCalled()
    expect(second.stopAll).not.toHaveBeenCalled()

    manager.dispose()

    expect(second.stopAll).toHaveBeenCalled()
    expect(second.dispose).toHaveBeenCalled()
  })
})
