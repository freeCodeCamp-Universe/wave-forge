import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
} from '../../synth/SimpleSynth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset } from '../helpers'
import type { InstrumentDefinition } from '../types'

type StringsPresetId = 'ensemble-pad' | 'warm-section'

interface StringsInstrumentOptions {
  context: BaseAudioContext
  output: AudioNode
  presetId?: string
  attackSeconds?: number
  decaySeconds?: number
  sustainLevel?: number
  releaseSeconds?: number
}

interface StringsPreset {
  id: StringsPresetId
  attackSeconds: number
  decaySeconds: number
  sustainLevel: number
  releaseSeconds: number
  oscillatorLevels: number[]
  detuneCents: number[]
  chorusRates: number[]
  chorusDepthCents: number
}

interface ActiveStringsVoice {
  nodes: Array<AudioNode & { stop?: (when?: number) => void }>
  voiceGains: GainNode[]
  stopTime: number
  sustainGains: number[]
}

const STRINGS_PRESETS: Record<StringsPresetId, StringsPreset> = {
  'ensemble-pad': {
    id: 'ensemble-pad',
    attackSeconds: 0.32,
    decaySeconds: 0.35,
    sustainLevel: 0.82,
    releaseSeconds: 0.65,
    oscillatorLevels: [0.24, 0.3, 0.24, 0.16, 0.14],
    detuneCents: [-9, -3, 0, 4, 10],
    chorusRates: [0.18, 0.23, 0.29, 0.34, 0.41],
    chorusDepthCents: 5,
  },
  'warm-section': {
    id: 'warm-section',
    attackSeconds: 0.42,
    decaySeconds: 0.28,
    sustainLevel: 0.88,
    releaseSeconds: 0.8,
    oscillatorLevels: [0.22, 0.28, 0.26, 0.18, 0.12],
    detuneCents: [-7, -2, 0, 3, 8],
    chorusRates: [0.14, 0.2, 0.25, 0.31, 0.37],
    chorusDepthCents: 4,
  },
}

const DEFAULT_VELOCITY = 100
const DEFAULT_AUDITION_DURATION_SECONDS = 1.2
const MIN_AUDITION_DURATION_SECONDS = 0.08
const MAX_AUDITION_DURATION_SECONDS = 4
const EMERGENCY_RELEASE_SECONDS = 0.06

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

const centsToRatio = (cents: number): number => 2 ** (cents / 1200)

const getPreset = (presetId: string | undefined): StringsPreset =>
  presetId === 'warm-section' ? STRINGS_PRESETS['warm-section'] : STRINGS_PRESETS['ensemble-pad']

export class StringsInstrument {
  private readonly context: BaseAudioContext
  private readonly output: AudioNode
  private readonly preset: StringsPreset
  private readonly attackSeconds: number
  private readonly decaySeconds: number
  private readonly sustainLevel: number
  private readonly releaseSeconds: number
  private readonly voices = new Map<number, ActiveStringsVoice>()
  private readonly auditionVoices = new Set<ActiveStringsVoice>()
  private disposed = false

  constructor(options: StringsInstrumentOptions) {
    this.context = options.context
    this.output = options.output
    this.preset = getPreset(options.presetId)
    this.attackSeconds = Math.max(0.001, options.attackSeconds ?? this.preset.attackSeconds)
    this.decaySeconds = Math.max(0, options.decaySeconds ?? this.preset.decaySeconds)
    this.sustainLevel = clamp(options.sustainLevel ?? this.preset.sustainLevel, 0, 1)
    this.releaseSeconds = Math.max(0.001, options.releaseSeconds ?? this.preset.releaseSeconds)
  }

  noteOn(pitch: number, time = this.context.currentTime, velocity = DEFAULT_VELOCITY): void {
    this.assertNotDisposed()
    this.noteOff(pitch, time)

    const startTime = Math.max(this.context.currentTime, time)
    const voice = this.createVoice(pitch, startTime, velocity, () => {
      if (this.voices.get(pitch) === voice) {
        this.voices.delete(pitch)
      }
    })

    this.voices.set(pitch, voice)
  }

  noteOff(pitch: number, time = this.context.currentTime): void {
    const voice = this.voices.get(pitch)
    if (!voice || Number.isFinite(voice.stopTime)) return

    this.releaseVoice(voice, Math.max(this.context.currentTime, time), this.releaseSeconds)
  }

  triggerNote(
    pitch: number,
    startTime: number,
    duration: number,
    velocity = DEFAULT_VELOCITY
  ): void {
    this.noteOn(pitch, startTime, velocity)
    this.noteOff(pitch, startTime + Math.max(0, duration))
  }

  auditionNote(
    pitch: number,
    velocity = DEFAULT_VELOCITY,
    durationSeconds = DEFAULT_AUDITION_DURATION_SECONDS
  ): void {
    this.assertNotDisposed()

    const startTime = this.context.currentTime
    const duration = clamp(
      Number.isFinite(durationSeconds) ? durationSeconds : DEFAULT_AUDITION_DURATION_SECONDS,
      MIN_AUDITION_DURATION_SECONDS,
      MAX_AUDITION_DURATION_SECONDS
    )
    const voice = this.createVoice(pitch, startTime, velocity, () => {
      this.auditionVoices.delete(voice)
    })

    this.auditionVoices.add(voice)
    this.releaseVoice(voice, startTime + duration, this.releaseSeconds)
  }

  releaseAll(time = this.context.currentTime): void {
    const releaseStartTime = Math.max(this.context.currentTime, time)

    for (const voice of this.voices.values()) {
      if (!Number.isFinite(voice.stopTime)) {
        this.releaseVoice(voice, releaseStartTime, EMERGENCY_RELEASE_SECONDS)
      }
    }

    for (const voice of this.auditionVoices) {
      if (voice.stopTime > releaseStartTime) {
        this.releaseVoice(voice, releaseStartTime, EMERGENCY_RELEASE_SECONDS)
      }
    }
  }

  getActiveVoiceCount(): number {
    return this.voices.size + this.auditionVoices.size
  }

  dispose(): void {
    if (this.disposed) return

    this.releaseAll()
    for (const [pitch, voice] of this.voices) {
      this.cleanupVoice(voice)
      this.voices.delete(pitch)
    }
    for (const voice of this.auditionVoices) {
      this.cleanupVoice(voice)
    }
    this.auditionVoices.clear()
    this.disposed = true
  }

  private createVoice(
    pitch: number,
    startTime: number,
    velocity: number,
    onEnded: () => void
  ): ActiveStringsVoice {
    const frequency = midiPitchToFrequency(pitch)
    const velocityGain = normalizeVelocity(velocity)
    const velocityRatio = normalizeVelocityRatio(velocity)
    const attackEndTime = startTime + this.attackSeconds
    const decayEndTime = attackEndTime + this.decaySeconds
    const oscillators = this.preset.detuneCents.map((detuneCents, index) => {
      const oscillator = this.context.createOscillator()
      oscillator.type = index % 2 === 0 ? 'sawtooth' : 'triangle'
      oscillator.frequency.setValueAtTime(frequency * centsToRatio(detuneCents), startTime)
      return oscillator
    })
    const chorusOscillators = this.preset.chorusRates.map((rate) => {
      const oscillator = this.context.createOscillator()
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(rate, startTime)
      return oscillator
    })
    const chorusDepths = chorusOscillators.map(() => {
      const gain = this.context.createGain()
      gain.gain.setValueAtTime((frequency * this.preset.chorusDepthCents) / 1200, startTime)
      return gain
    })
    const voiceGains = oscillators.map(() => this.context.createGain())
    const sustainGains = this.preset.oscillatorLevels.map(
      (level) => velocityGain * level * this.sustainLevel
    )

    voiceGains.forEach((gain, index) => {
      const peakGain =
        velocityGain * this.preset.oscillatorLevels[index] * (0.85 + velocityRatio * 0.2)
      gain.gain.setValueAtTime(0, startTime)
      gain.gain.linearRampToValueAtTime(peakGain, attackEndTime)
      gain.gain.linearRampToValueAtTime(sustainGains[index], decayEndTime)
    })

    oscillators.forEach((oscillator, index) => {
      chorusOscillators[index].connect(chorusDepths[index])
      chorusDepths[index].connect(oscillator.frequency)
      oscillator.connect(voiceGains[index])
      voiceGains[index].connect(this.output)
      chorusOscillators[index].start(startTime)
      oscillator.start(startTime)
    })

    const nodes = [...oscillators, ...chorusOscillators, ...chorusDepths, ...voiceGains]
    const voice: ActiveStringsVoice = {
      nodes,
      voiceGains,
      stopTime: Number.POSITIVE_INFINITY,
      sustainGains,
    }

    oscillators[0].onended = () => {
      onEnded()
      this.cleanupVoice(voice)
    }

    return voice
  }

  private releaseVoice(
    voice: ActiveStringsVoice,
    releaseStartTime: number,
    releaseSeconds: number
  ): void {
    const stopTime = releaseStartTime + releaseSeconds

    voice.voiceGains.forEach((gain, index) => {
      gain.gain.cancelScheduledValues(releaseStartTime)
      gain.gain.setValueAtTime(voice.sustainGains[index], releaseStartTime)
      gain.gain.linearRampToValueAtTime(0, stopTime)
    })

    for (const node of voice.nodes) {
      node.stop?.(stopTime)
    }
    voice.stopTime = stopTime
  }

  private cleanupVoice(voice: ActiveStringsVoice): void {
    for (const node of voice.nodes) {
      node.disconnect()
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('StringsInstrument has been disposed')
    }
  }
}

export const stringsDefinition: InstrumentDefinition = {
  id: 'strings',
  name: 'Strings',
  metadata: {
    id: 'strings',
    name: 'Strings',
    category: 'ensemble',
    description:
      'A simple ensemble pad with slow attack, medium release, detuned oscillators, and built-in chorus movement.',
    supportsSustainPedal: false,
    supportsVelocity: true,
    adsr: createAdsr(0.32, 0.35, 0.82, 0.65),
    presets: [
      createPreset('ensemble-pad', 'Ensemble Pad', {
        presetId: 'ensemble-pad',
        attackSeconds: 0.32,
        decaySeconds: 0.35,
        sustainLevel: 0.82,
        releaseSeconds: 0.65,
      }),
      createPreset('warm-section', 'Warm Section', {
        presetId: 'warm-section',
        attackSeconds: 0.42,
        decaySeconds: 0.28,
        sustainLevel: 0.88,
        releaseSeconds: 0.8,
      }),
    ],
  },
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'strings',
      'Strings',
      false,
      true,
      new StringsInstrument({
        context,
        output,
        presetId: settings?.presetId,
        attackSeconds: settings?.attackSeconds,
        decaySeconds: settings?.decaySeconds,
        sustainLevel: settings?.sustainLevel,
        releaseSeconds: settings?.releaseSeconds,
      })
    ),
}
