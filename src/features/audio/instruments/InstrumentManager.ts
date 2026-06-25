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
import { stringsDefinition } from './Strings'
import type { InstrumentDefinition, InstrumentFactoryContext, InstrumentId } from './types'

const DEFINITIONS: InstrumentDefinition[] = [
  simpleSynthDefinition,
  drumKitDefinition,
  samplerDefinition,
  electricPianoDefinition,
  grandPianoDefinition,
  bassDefinition,
  organDefinition,
  stringsDefinition,
  leadDefinition,
  padDefinition,
]

const LEGACY_KIND_TO_INSTRUMENT_ID: Record<TrackInstrumentKind, InstrumentId> = {
  'simple-synth': 'simple-synth',
  sampler: 'sampler',
  drumKit: 'drum-kit',
}

const INSTRUMENT_ID_TO_LEGACY_KIND: Record<InstrumentId, TrackInstrumentKind> = {
  'simple-synth': 'simple-synth',
  'drum-kit': 'drumKit',
  sampler: 'sampler',
  'electric-piano': 'simple-synth',
  'grand-piano': 'simple-synth',
  bass: 'simple-synth',
  organ: 'simple-synth',
  strings: 'simple-synth',
  lead: 'simple-synth',
  pad: 'simple-synth',
}

export const isInstrumentId = (value: unknown): value is InstrumentId =>
  typeof value === 'string' && DEFINITIONS.some((definition) => definition.id === value)

export const getInstrumentIdFromKind = (kind: TrackInstrumentKind | undefined): InstrumentId => {
  if (!kind) return 'simple-synth'
  return LEGACY_KIND_TO_INSTRUMENT_ID[kind] ?? 'simple-synth'
}

export const getLegacyInstrumentKind = (instrumentId: InstrumentId): TrackInstrumentKind =>
  INSTRUMENT_ID_TO_LEGACY_KIND[instrumentId]

export const getTrackInstrumentId = (
  track: Pick<Track, 'instrument' | 'instrumentId'>
): InstrumentId => {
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
  private readonly definitions = new Map<InstrumentId, InstrumentDefinition>()

  constructor(definitions: InstrumentDefinition[] = DEFINITIONS) {
    for (const definition of definitions) {
      this.definitions.set(definition.id, definition)
    }
  }

  getDefinitions(): InstrumentDefinition[] {
    return Array.from(this.definitions.values())
  }

  getDefinition(instrumentId: InstrumentId | undefined): InstrumentDefinition {
    return this.definitions.get(instrumentId ?? 'simple-synth') ?? simpleSynthDefinition
  }

  getDisplayName(instrumentId: InstrumentId | undefined): string {
    return this.getDefinition(instrumentId).name
  }

  createInstrument(instrumentId: InstrumentId | undefined, context: InstrumentFactoryContext) {
    return this.getDefinition(instrumentId).createInstrument(context)
  }
}

export const instrumentManager = new InstrumentManager()
