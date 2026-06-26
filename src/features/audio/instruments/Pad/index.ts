import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
} from '../../synth/SimpleSynth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset } from '../helpers'
import type { InstrumentDefinition } from '../types'

type PadPresetId = 'ambient-pad' | 'wide-pad'

interface PadInstrumentOptions {
  context: BaseAudioContext
  output: AudioNode
  presetId?: string
  waveform?: OscillatorType
  attackSeconds?: number
  decaySeconds?: number
  sustainLevel?: number
  releaseSeconds?: number
}

interface PadPreset {
  id: PadPresetId
  waveform: OscillatorType
  attackSeconds: number
  decaySeconds: number
  sustainLevel: number
  releaseSeconds: number
  oscillatorLevels: number[]
  detuneCents: number[]
  panPositions: number[]
  chorusRates: number[]
  chorusDepthCents: number
  onsetLevel: number
}

interface ActivePadVoice {
  nodes: Array<AudioNode & { stop?: (when?: number) => void }>
  voiceGains: GainNode[]
  stopTime: number
  sustainGains: number[]
}

const PAD_PRESETS: Record<PadPresetId, PadPreset> = {
  'ambient-pad': {
    id: 'ambient-pad',
    waveform: 'triangle',
    attackSeconds: 0.7,
    decaySeconds: 0.75,
    sustainLevel: 0.86,
    releaseSeconds: 2.4,
    oscillatorLevels: [0.2, 0.18, 0.24, 0.18, 0.2],
    detuneCents: [-14, -7, 0, 7, 14],
    panPositions: [-0.78, -0.36, 0, 0.36, 0.78],
    chorusRates: [0.08, 0.11, 0.15, 0.19, 0.23],
    chorusDepthCents: 7,
    onsetLevel: 0.24,
  },
  'wide-pad': {
    id: 'wide-pad',
    waveform: 'sawtooth',
    attackSeconds: 0.9,
    decaySeconds: 0.9,
    sustainLevel: 0.88,
    releaseSeconds: 3,
    oscillatorLevels: [0.16, 0.2, 0.22, 0.2, 0.16],
    detuneCents: [-18, -9, 0, 9, 18],
    panPositions: [-0.88, -0.48, 0, 0.48, 0.88],
    chorusRates: [0.07, 0.1, 0.14, 0.18, 0.22],
    chorusDepthCents: 9,
    onsetLevel: 0.2,
  },
}

const DEFAULT_VELOCITY = 100
const DEFAULT_AUDITION_DURATION_SECONDS = 2.5
const MIN_AUDITION_DURATION_SECONDS = 0.2
const MAX_AUDITION_DURATION_SECONDS = 8
const EMERGENCY_RELEASE_SECONDS = 0.12

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

const centsToRatio = (cents: number): number => 2 ** (cents / 1200)

const getPreset = (presetId: string | undefined): PadPreset =>
  presetId === 'wide-pad' ? PAD_PRESETS['wide-pad'] : PAD_PRESETS['ambient-pad']

export class PadInstrument {
  private readonly context: BaseAudioContext
  private readonly output: AudioNode
  private readonly preset: PadPreset
  private readonly waveform: OscillatorType
  private readonly attackSeconds: number
  private readonly decaySeconds: number
  private readonly sustainLevel: number
  private readonly releaseSeconds: number
  private readonly voices = new Map<number, ActivePadVoice>()
  private readonly auditionVoices = new Set<ActivePadVoice>()
  private disposed = false

  constructor(options: PadInstrumentOptions) {
    this.context = options.context
    this.output = options.output
    this.preset = getPreset(options.presetId)
    this.waveform = options.waveform ?? this.preset.waveform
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
  ): ActivePadVoice {
    const frequency = midiPitchToFrequency(pitch)
    const velocityGain = normalizeVelocity(velocity)
    const velocityRatio = normalizeVelocityRatio(velocity)
    const onsetEndTime = startTime + Math.min(0.05, this.attackSeconds * 0.2)
    const attackEndTime = startTime + this.attackSeconds
    const decayEndTime = attackEndTime + this.decaySeconds
    const oscillators = this.preset.detuneCents.map((detuneCents) => {
      const oscillator = this.context.createOscillator()
      oscillator.type = this.waveform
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
    const panners = this.preset.panPositions.map((panPosition) => {
      const panner = this.context.createStereoPanner()
      panner.pan.setValueAtTime(panPosition, startTime)
      return panner
    })
    const sustainGains = this.preset.oscillatorLevels.map(
      (level) => velocityGain * level * this.sustainLevel
    )

    voiceGains.forEach((gain, index) => {
      const peakGain =
        velocityGain * this.preset.oscillatorLevels[index] * (0.82 + velocityRatio * 0.16)
      const onsetGain = peakGain * this.preset.onsetLevel
      gain.gain.setValueAtTime(0, startTime)
      gain.gain.linearRampToValueAtTime(onsetGain, onsetEndTime)
      gain.gain.linearRampToValueAtTime(peakGain, attackEndTime)
      gain.gain.linearRampToValueAtTime(sustainGains[index], decayEndTime)
    })

    oscillators.forEach((oscillator, index) => {
      chorusOscillators[index].connect(chorusDepths[index])
      chorusDepths[index].connect(oscillator.frequency)
      oscillator.connect(voiceGains[index])
      voiceGains[index].connect(panners[index])
      panners[index].connect(this.output)
      chorusOscillators[index].start(startTime)
      oscillator.start(startTime)
    })

    const nodes = [...oscillators, ...chorusOscillators, ...chorusDepths, ...voiceGains, ...panners]
    const voice: ActivePadVoice = {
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
    voice: ActivePadVoice,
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

  private cleanupVoice(voice: ActivePadVoice): void {
    for (const node of voice.nodes) {
      node.disconnect()
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('PadInstrument has been disposed')
    }
  }
}

export const padDefinition: InstrumentDefinition = {
  id: 'pad',
  name: 'Pad',
  metadata: {
    id: 'pad',
    name: 'Pad',
    category: 'synth',
    description:
      'An ambient sustained pad with long attack, long release, layered oscillators, chorus movement, and wide stereo spread.',
    supportsSustainPedal: false,
    supportsVelocity: true,
    defaultWaveform: 'triangle',
    adsr: createAdsr(0.7, 0.75, 0.86, 2.4),
    presets: [
      createPreset('ambient-pad', 'Ambient Pad', {
        presetId: 'ambient-pad',
        waveform: 'triangle',
        attackSeconds: 0.7,
        decaySeconds: 0.75,
        sustainLevel: 0.86,
        releaseSeconds: 2.4,
      }),
      createPreset('wide-pad', 'Wide Pad', {
        presetId: 'wide-pad',
        waveform: 'sawtooth',
        attackSeconds: 0.9,
        decaySeconds: 0.9,
        sustainLevel: 0.88,
        releaseSeconds: 3,
      }),
    ],
  },
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'pad',
      'Pad',
      false,
      true,
      new PadInstrument({
        context,
        output,
        presetId: settings?.presetId,
        waveform: settings?.waveform,
        attackSeconds: settings?.attackSeconds,
        decaySeconds: settings?.decaySeconds,
        sustainLevel: settings?.sustainLevel,
        releaseSeconds: settings?.releaseSeconds,
      })
    ),
}
