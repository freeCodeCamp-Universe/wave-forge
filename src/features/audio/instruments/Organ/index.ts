import { SimpleSynth } from '../../synth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset, createSimpleSynthMetadata } from '../helpers'
import type { InstrumentDefinition } from '../types'

export const organDefinition: InstrumentDefinition = {
  id: 'organ',
  name: 'Organ',
  metadata: createSimpleSynthMetadata({
    id: 'organ',
    name: 'Organ',
    category: 'keys',
    description: 'A sustained organ voice with minimal decay and a steady body.',
    defaultWaveform: 'sine',
    adsr: createAdsr(0.015, 0.02, 0.95, 0.16),
    presets: [
      createPreset('drawbar', 'Drawbar', {
        waveform: 'sine',
        attackSeconds: 0.015,
        decaySeconds: 0.02,
        sustainLevel: 0.95,
        releaseSeconds: 0.16,
      }),
    ],
  }),
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'organ',
      'Organ',
      false,
      true,
      new SimpleSynth({
        context,
        output,
        waveform: settings?.waveform ?? 'sine',
        attackSeconds: settings?.attackSeconds ?? 0.015,
        decaySeconds: settings?.decaySeconds ?? 0.02,
        sustainLevel: settings?.sustainLevel ?? 0.95,
        releaseSeconds: settings?.releaseSeconds ?? 0.16,
      })
    ),
}
