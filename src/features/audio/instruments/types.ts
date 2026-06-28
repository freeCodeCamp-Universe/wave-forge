import type { TrackInstrumentSettings, TrackInstrumentWaveform } from '../../timeline/types'

export type BuiltInInstrumentId =
  | 'simple-synth'
  | 'drum-kit'
  | 'sampler'
  | 'electric-piano'
  | 'grand-piano'
  | 'bass'
  | 'organ'
  | 'lead'
  | 'pad'

export type InstrumentId = BuiltInInstrumentId | (string & {})

export type InstrumentCategory = 'synth' | 'keys' | 'drums' | 'sample' | 'bass' | 'ensemble'

export interface Instrument {
  id: InstrumentId
  name: string
  supportsSustainPedal: boolean
  supportsVelocity: boolean
  triggerNote(pitch: number, startTime: number, duration: number, velocity?: number): void
  releaseNote(pitch: number, time?: number): void
  stopAll(time?: number): void
  getDisplayName(): string
}

export interface InstrumentPreset {
  id: string
  name: string
  settings: Partial<TrackInstrumentSettings>
}

export interface InstrumentAdsrDefaults {
  attackSeconds: number
  decaySeconds: number
  sustainLevel: number
  releaseSeconds: number
}

export interface InstrumentPlayableRange {
  lowMidi: number
  highMidi: number
}

export interface InstrumentMetadata {
  id: InstrumentId
  name: string
  category: InstrumentCategory
  description: string
  supportsSustainPedal: boolean
  supportsVelocity: boolean
  defaultWaveform?: TrackInstrumentWaveform
  adsr: InstrumentAdsrDefaults
  presets: InstrumentPreset[]
  displayName?: string
  playableRange?: InstrumentPlayableRange
  recommendedRange?: InstrumentPlayableRange
  sampleCoverage?: InstrumentPlayableRange & {
    mappedSamples?: number
  }
}

export interface InstrumentFactoryContext {
  context: BaseAudioContext
  output: AudioNode
  settings?: TrackInstrumentSettings
  sampleBuffer?: AudioBuffer
  cacheKey?: string
}

export interface InstrumentDefinition {
  id: InstrumentId
  name: string
  metadata: InstrumentMetadata
  createInstrument(context: InstrumentFactoryContext): Instrument
}
