import { DrumKitInstrument } from '../../synth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset } from '../helpers'
import type { InstrumentDefinition } from '../types'

export const drumKitDefinition: InstrumentDefinition = {
  id: 'drum-kit',
  name: 'Drum Kit',
  metadata: {
    id: 'drum-kit',
    name: 'Drum Kit',
    category: 'drums',
    description: 'A synthesized drum kit mapped to the drum editor rows.',
    supportsSustainPedal: false,
    supportsVelocity: true,
    adsr: createAdsr(0.001, 0.08, 0, 0.03),
    presets: [createPreset('default', 'Default Kit', {})],
  },
  createInstrument: ({ context, output }) =>
    new InstrumentAdapter(
      'drum-kit',
      'Drum Kit',
      false,
      true,
      new DrumKitInstrument({ context, output })
    ),
}
