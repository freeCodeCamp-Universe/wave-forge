import { SimpleSynth } from '../../synth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset, createSimpleSynthMetadata } from '../helpers'
import type { InstrumentDefinition } from '../types'

export const stringsDefinition: InstrumentDefinition = {
  id: 'strings',
  name: 'Strings',
  metadata: createSimpleSynthMetadata({
    id: 'strings',
    name: 'Strings',
    category: 'ensemble',
    description: 'A slow-attack ensemble pad for chords and sustained parts.',
    defaultWaveform: 'sawtooth',
    adsr: createAdsr(0.18, 0.2, 0.75, 0.45),
    presets: [
      createPreset('ensemble', 'Ensemble', {
        waveform: 'sawtooth',
        attackSeconds: 0.18,
        decaySeconds: 0.2,
        sustainLevel: 0.75,
        releaseSeconds: 0.45,
      }),
    ],
  }),
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'strings',
      'Strings',
      false,
      true,
      new SimpleSynth({
        context,
        output,
        waveform: settings?.waveform ?? 'sawtooth',
        attackSeconds: settings?.attackSeconds ?? 0.18,
        decaySeconds: settings?.decaySeconds ?? 0.2,
        sustainLevel: settings?.sustainLevel ?? 0.75,
        releaseSeconds: settings?.releaseSeconds ?? 0.45,
      })
    ),
}
