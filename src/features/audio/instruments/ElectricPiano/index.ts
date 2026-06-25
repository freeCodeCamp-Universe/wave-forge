import { SimpleSynth } from '../../synth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset, createSimpleSynthMetadata } from '../helpers'
import type { InstrumentDefinition } from '../types'

export const electricPianoDefinition: InstrumentDefinition = {
  id: 'electric-piano',
  name: 'Electric Piano',
  metadata: createSimpleSynthMetadata({
    id: 'electric-piano',
    name: 'Electric Piano',
    category: 'keys',
    description: 'A mellow keyed instrument preset with a quick attack and soft release.',
    defaultWaveform: 'sine',
    adsr: createAdsr(0.006, 0.18, 0.55, 0.28),
    presets: [
      createPreset('soft-keys', 'Soft Keys', {
        waveform: 'sine',
        attackSeconds: 0.006,
        decaySeconds: 0.18,
        sustainLevel: 0.55,
        releaseSeconds: 0.28,
      }),
    ],
  }),
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'electric-piano',
      'Electric Piano',
      false,
      true,
      new SimpleSynth({
        context,
        output,
        waveform: settings?.waveform ?? 'sine',
        attackSeconds: settings?.attackSeconds ?? 0.006,
        decaySeconds: settings?.decaySeconds ?? 0.18,
        sustainLevel: settings?.sustainLevel ?? 0.55,
        releaseSeconds: settings?.releaseSeconds ?? 0.28,
      })
    ),
}
