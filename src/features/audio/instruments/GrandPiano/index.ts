import { SimpleSynth } from '../../synth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset, createSimpleSynthMetadata } from '../helpers'
import type { InstrumentDefinition } from '../types'

export const grandPianoDefinition: InstrumentDefinition = {
  id: 'grand-piano',
  name: 'Grand Piano',
  metadata: createSimpleSynthMetadata({
    id: 'grand-piano',
    name: 'Grand Piano',
    category: 'keys',
    description: 'A bright piano-style synth voice with fast attack and natural decay.',
    defaultWaveform: 'triangle',
    adsr: createAdsr(0.004, 0.28, 0.35, 0.18),
    presets: [
      createPreset('concert', 'Concert', {
        waveform: 'triangle',
        attackSeconds: 0.004,
        decaySeconds: 0.28,
        sustainLevel: 0.35,
        releaseSeconds: 0.18,
      }),
    ],
  }),
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'grand-piano',
      'Grand Piano',
      false,
      true,
      new SimpleSynth({
        context,
        output,
        waveform: settings?.waveform ?? 'triangle',
        attackSeconds: settings?.attackSeconds ?? 0.004,
        decaySeconds: settings?.decaySeconds ?? 0.28,
        sustainLevel: settings?.sustainLevel ?? 0.35,
        releaseSeconds: settings?.releaseSeconds ?? 0.18,
      })
    ),
}
