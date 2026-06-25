import type { TrackInstrumentSettings, TrackInstrumentWaveform } from '../../timeline/types'
import type { InstrumentAdsrDefaults, InstrumentMetadata, InstrumentPreset } from './types'

export const createAdsr = (
  attackSeconds: number,
  decaySeconds: number,
  sustainLevel: number,
  releaseSeconds: number
): InstrumentAdsrDefaults => ({
  attackSeconds,
  decaySeconds,
  sustainLevel,
  releaseSeconds,
})

export const createPreset = (
  id: string,
  name: string,
  settings: Partial<TrackInstrumentSettings>
): InstrumentPreset => ({
  id,
  name,
  settings,
})

export const createSimpleSynthMetadata = (
  metadata: Omit<InstrumentMetadata, 'supportsSustainPedal' | 'supportsVelocity' | 'presets'> & {
    defaultWaveform: TrackInstrumentWaveform
    presets?: InstrumentPreset[]
  }
): InstrumentMetadata => ({
  ...metadata,
  supportsSustainPedal: false,
  supportsVelocity: true,
  presets: metadata.presets ?? [
    createPreset('default', metadata.name, {
      waveform: metadata.defaultWaveform,
      attackSeconds: metadata.adsr.attackSeconds,
      decaySeconds: metadata.adsr.decaySeconds,
      sustainLevel: metadata.adsr.sustainLevel,
      releaseSeconds: metadata.adsr.releaseSeconds,
    }),
  ],
})
