import { SimpleSynth } from '../../synth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset, createSimpleSynthMetadata } from '../helpers'
import type { InstrumentDefinition } from '../types'

export const padDefinition: InstrumentDefinition = {
  id: 'pad',
  name: 'Pad',
  metadata: createSimpleSynthMetadata({
    id: 'pad',
    name: 'Pad',
    category: 'synth',
    description: 'A soft synth pad with a gradual attack and long release.',
    defaultWaveform: 'triangle',
    adsr: createAdsr(0.28, 0.3, 0.8, 0.7),
    presets: [
      createPreset('warm', 'Warm Pad', {
        waveform: 'triangle',
        attackSeconds: 0.28,
        decaySeconds: 0.3,
        sustainLevel: 0.8,
        releaseSeconds: 0.7,
      }),
    ],
  }),
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'pad',
      'Pad',
      false,
      true,
      new SimpleSynth({
        context,
        output,
        waveform: settings?.waveform ?? 'triangle',
        attackSeconds: settings?.attackSeconds ?? 0.28,
        decaySeconds: settings?.decaySeconds ?? 0.3,
        sustainLevel: settings?.sustainLevel ?? 0.8,
        releaseSeconds: settings?.releaseSeconds ?? 0.7,
      })
    ),
}
