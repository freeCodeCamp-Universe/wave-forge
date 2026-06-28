import type { Track, TrackInstrumentKind, TrackInstrumentSettings } from '../../timeline/types'
import { bassDefinition } from './Bass'
import { drumKitDefinition } from './DrumKit'
import { electricPianoDefinition } from './ElectricPiano'
import { grandPianoDefinition } from './GrandPiano'
import { leadDefinition } from './Lead'
import { organDefinition } from './Organ'
import { padDefinition } from './Pad'
import { samplerDefinition } from './Sampler'
import { simpleSynthDefinition } from './SimpleSynth'
import type {
  BuiltInInstrumentId,
  Instrument,
  InstrumentDefinition,
  InstrumentFactoryContext,
  InstrumentId,
} from './types'

const DEFAULT_INSTRUMENT_ID: BuiltInInstrumentId = 'simple-synth'

const DEFINITIONS: InstrumentDefinition[] = [
  simpleSynthDefinition,
  drumKitDefinition,
  samplerDefinition,
  electricPianoDefinition,
  grandPianoDefinition,
  bassDefinition,
  organDefinition,
  leadDefinition,
  padDefinition,
]

const REMOVED_SAMPLED_STRING_INSTRUMENT_IDS = new Set([
  'sampled-violins',
  'sampled-violas',
  'sampled-celli',
  'sampled-basses',
  'string-ensemble',
])

const LEGACY_KIND_TO_INSTRUMENT_ID: Record<TrackInstrumentKind, BuiltInInstrumentId> = {
  'simple-synth': 'simple-synth',
  sampler: 'sampler',
  drumKit: 'drum-kit',
}

const INSTRUMENT_ID_TO_LEGACY_KIND: Record<BuiltInInstrumentId, TrackInstrumentKind> = {
  'simple-synth': 'simple-synth',
  'drum-kit': 'drumKit',
  sampler: 'sampler',
  'electric-piano': 'simple-synth',
  'grand-piano': 'simple-synth',
  bass: 'simple-synth',
  organ: 'simple-synth',
  lead: 'simple-synth',
  pad: 'simple-synth',
}

interface CachedInstrumentEntry {
  instrumentId: InstrumentId
  instrument: Instrument
}

const disposeInstrument = (instrument: Instrument): void => {
  instrument.stopAll()
  ;(instrument as Instrument & { dispose?: () => void }).dispose?.()
}

export const isInstrumentId = (value: unknown): value is InstrumentId =>
  typeof value === 'string' && DEFINITIONS.some((definition) => definition.id === value)

export const isRemovedSampledStringInstrumentId = (value: unknown): value is string =>
  typeof value === 'string' && REMOVED_SAMPLED_STRING_INSTRUMENT_IDS.has(value)

export const getInstrumentIdFromKind = (kind: TrackInstrumentKind | undefined): InstrumentId => {
  if (!kind) return DEFAULT_INSTRUMENT_ID
  return LEGACY_KIND_TO_INSTRUMENT_ID[kind] ?? DEFAULT_INSTRUMENT_ID
}

export const getLegacyInstrumentKind = (instrumentId: InstrumentId): TrackInstrumentKind =>
  INSTRUMENT_ID_TO_LEGACY_KIND[instrumentId as BuiltInInstrumentId] ?? 'simple-synth'

export const getTrackInstrumentId = (
  track: Pick<Track, 'instrument' | 'instrumentId'>
): InstrumentId => {
  if (isRemovedSampledStringInstrumentId(track.instrumentId)) return DEFAULT_INSTRUMENT_ID

  if (
    track.instrumentId === 'simple-synth' &&
    (track.instrument?.kind === 'drumKit' || track.instrument?.kind === 'sampler')
  ) {
    return getInstrumentIdFromKind(track.instrument.kind)
  }

  if (isInstrumentId(track.instrumentId)) return track.instrumentId
  return getInstrumentIdFromKind(track.instrument?.kind)
}

export const getInstrumentIdFromSettings = (
  settings: TrackInstrumentSettings | undefined
): InstrumentId => getInstrumentIdFromKind(settings?.kind)

export class InstrumentManager {
  private readonly definitions = new Map<string, InstrumentDefinition>()
  private readonly cache = new Map<string, CachedInstrumentEntry>()

  constructor(definitions: InstrumentDefinition[] = DEFINITIONS) {
    for (const definition of definitions) {
      this.register(definition)
    }
  }

  register(definition: InstrumentDefinition, options: { replace?: boolean } = {}): void {
    if (this.definitions.has(definition.id) && !options.replace) {
      throw new Error(`Instrument "${definition.id}" is already registered.`)
    }

    this.definitions.set(definition.id, definition)
  }

  get(instrumentId: InstrumentId | undefined): InstrumentDefinition {
    return this.definitions.get(instrumentId ?? DEFAULT_INSTRUMENT_ID) ?? simpleSynthDefinition
  }

  create(instrumentId: InstrumentId | undefined, context: InstrumentFactoryContext): Instrument {
    const definition = this.get(instrumentId)
    const cacheKey = context.cacheKey

    if (cacheKey) {
      const cached = this.cache.get(cacheKey)
      if (cached?.instrumentId === definition.id) {
        return cached.instrument
      }

      if (cached) {
        disposeInstrument(cached.instrument)
        this.cache.delete(cacheKey)
      }
    }

    const instrument = definition.createInstrument(context)
    if (cacheKey) {
      this.cache.set(cacheKey, { instrumentId: definition.id, instrument })
    }

    return instrument
  }

  dispose(target?: InstrumentId | string): void {
    if (!target) {
      for (const cached of this.cache.values()) {
        disposeInstrument(cached.instrument)
      }
      this.cache.clear()
      return
    }

    const cached = this.cache.get(target)
    if (cached) {
      disposeInstrument(cached.instrument)
      this.cache.delete(target)
      return
    }

    for (const [cacheKey, entry] of this.cache) {
      if (entry.instrumentId !== target) continue
      disposeInstrument(entry.instrument)
      this.cache.delete(cacheKey)
    }
  }

  getDefinitions(): InstrumentDefinition[] {
    return Array.from(this.definitions.values())
  }

  getDefinition(instrumentId: InstrumentId | undefined): InstrumentDefinition {
    return this.get(instrumentId)
  }

  getDisplayName(instrumentId: InstrumentId | undefined): string {
    return this.get(instrumentId).name
  }

  createInstrument(instrumentId: InstrumentId | undefined, context: InstrumentFactoryContext) {
    return this.create(instrumentId, context)
  }
}

export const instrumentManager = new InstrumentManager()
