export {
  InstrumentManager,
  getInstrumentIdFromKind,
  getInstrumentIdFromSettings,
  getLegacyInstrumentKind,
  getTrackInstrumentId,
  instrumentManager,
  isInstrumentId,
  isRemovedSampledStringInstrumentId,
} from './InstrumentManager'
export { type ManagedInstrument } from './InstrumentAdapter'
export type {
  BuiltInInstrumentId,
  Instrument,
  InstrumentAdsrDefaults,
  InstrumentCategory,
  InstrumentDefinition,
  InstrumentFactoryContext,
  InstrumentId,
  InstrumentMetadata,
  InstrumentPreset,
} from './types'
