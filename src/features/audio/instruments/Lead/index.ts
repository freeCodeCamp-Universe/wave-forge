import { SimpleSynth } from '../../synth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset, createSimpleSynthMetadata } from '../helpers'
import type { InstrumentDefinition } from '../types'

export const leadDefinition: InstrumentDefinition = {
  id: 'lead',
  name: 'Lead',
  metadata: createSimpleSynthMetadata({
    id: 'lead',
    name: 'Lead',
    category: 'synth',
    description: 'A focused monophonic-style lead preset with a bright waveform.',
    defaultWaveform: 'sawtooth',
    adsr: createAdsr(0.006, 0.06, 0.65, 0.12),
    presets: [
      createPreset('bright', 'Bright Lead', {
        waveform: 'sawtooth',
        attackSeconds: 0.006,
        decaySeconds: 0.06,
        sustainLevel: 0.65,
        releaseSeconds: 0.12,
      }),
    ],
  }),
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'lead',
      'Lead',
      false,
      true,
      new SimpleSynth({
        context,
        output,
        waveform: settings?.waveform ?? 'sawtooth',
        attackSeconds: settings?.attackSeconds ?? 0.006,
        decaySeconds: settings?.decaySeconds ?? 0.06,
        sustainLevel: settings?.sustainLevel ?? 0.65,
        releaseSeconds: settings?.releaseSeconds ?? 0.12,
      })
    ),
}
