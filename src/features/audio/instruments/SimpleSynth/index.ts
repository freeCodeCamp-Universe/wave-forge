import { SimpleSynth } from '../../synth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset, createSimpleSynthMetadata } from '../helpers'
import type { InstrumentDefinition } from '../types'

export const simpleSynthDefinition: InstrumentDefinition = {
  id: 'simple-synth',
  name: 'Simple Synth',
  metadata: createSimpleSynthMetadata({
    id: 'simple-synth',
    name: 'Simple Synth',
    category: 'synth',
    description: 'A lightweight oscillator synth for MIDI clips and live audition.',
    defaultWaveform: 'triangle',
    adsr: createAdsr(0.01, 0.05, 0.8, 0.2),
    presets: [
      createPreset('triangle', 'Triangle', { waveform: 'triangle' }),
      createPreset('square', 'Square', { waveform: 'square' }),
      createPreset('saw', 'Saw Lead', { waveform: 'sawtooth' }),
    ],
  }),
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'simple-synth',
      'Simple Synth',
      false,
      true,
      new SimpleSynth({
        context,
        output,
        waveform: settings?.waveform ?? 'triangle',
        attackSeconds: settings?.attackSeconds,
        decaySeconds: settings?.decaySeconds,
        sustainLevel: settings?.sustainLevel,
        releaseSeconds: settings?.releaseSeconds,
      })
    ),
}
