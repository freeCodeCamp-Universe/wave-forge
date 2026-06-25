import { SamplerInstrument } from '../../synth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset } from '../helpers'
import type { InstrumentDefinition } from '../types'

export const samplerDefinition: InstrumentDefinition = {
  id: 'sampler',
  name: 'Sampler',
  metadata: {
    id: 'sampler',
    name: 'Sampler',
    category: 'sample',
    description: 'A sample-based instrument with root pitch, trim, and ADSR controls.',
    supportsSustainPedal: false,
    supportsVelocity: true,
    adsr: createAdsr(0.005, 0.03, 1, 0.03),
    presets: [createPreset('default', 'Default Sampler', { rootPitch: 60 })],
  },
  createInstrument: ({ context, output, settings, sampleBuffer }) =>
    new InstrumentAdapter(
      'sampler',
      'Sampler',
      false,
      true,
      new SamplerInstrument({
        context,
        output,
        sampleBuffer,
        rootPitch: settings?.rootPitch,
        attackSeconds: settings?.attackSeconds,
        decaySeconds: settings?.decaySeconds,
        sustainLevel: settings?.sustainLevel,
        releaseSeconds: settings?.releaseSeconds,
        trimStartSeconds: settings?.trimStartSeconds,
        trimEndSeconds: settings?.trimEndSeconds,
      })
    ),
}
