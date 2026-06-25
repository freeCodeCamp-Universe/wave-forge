import { SimpleSynth } from '../../synth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset, createSimpleSynthMetadata } from '../helpers'
import type { InstrumentDefinition } from '../types'

export const bassDefinition: InstrumentDefinition = {
  id: 'bass',
  name: 'Bass',
  metadata: createSimpleSynthMetadata({
    id: 'bass',
    name: 'Bass',
    category: 'bass',
    description: 'A rounded bass voice with a firm attack and short release.',
    defaultWaveform: 'square',
    adsr: createAdsr(0.008, 0.08, 0.7, 0.08),
    presets: [
      createPreset('round', 'Round Bass', {
        waveform: 'square',
        attackSeconds: 0.008,
        decaySeconds: 0.08,
        sustainLevel: 0.7,
        releaseSeconds: 0.08,
      }),
    ],
  }),
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'bass',
      'Bass',
      false,
      true,
      new SimpleSynth({
        context,
        output,
        waveform: settings?.waveform ?? 'square',
        attackSeconds: settings?.attackSeconds ?? 0.008,
        decaySeconds: settings?.decaySeconds ?? 0.08,
        sustainLevel: settings?.sustainLevel ?? 0.7,
        releaseSeconds: settings?.releaseSeconds ?? 0.08,
      })
    ),
}
