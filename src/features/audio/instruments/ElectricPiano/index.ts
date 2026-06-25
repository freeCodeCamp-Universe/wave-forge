import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
} from '../../synth/SimpleSynth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset } from '../helpers'
import type { InstrumentDefinition } from '../types'

type ElectricPianoPresetId = 'soft-ep' | 'bright-ep'

interface ElectricPianoInstrumentOptions {
  context: BaseAudioContext
  output: AudioNode
  presetId?: string
  attackSeconds?: number
  decaySeconds?: number
  sustainLevel?: number
  releaseSeconds?: number
}

interface ElectricPianoPreset {
  id: ElectricPianoPresetId
  attackSeconds: number
  decaySeconds: number
  sustainLevel: number
  releaseSeconds: number
  bodyLevel: number
  tineLevel: number
  bellLevel: number
  modulationIndex: number
  bellRatio: number
  bellDecaySeconds: number
}

interface ActiveElectricPianoVoice {
  nodes: Array<AudioNode & { stop?: (when?: number) => void }>
  bodyGain: GainNode
  tineGain: GainNode
  bellGain: GainNode
  stopTime: number
  sustainBodyGain: number
  sustainTineGain: number
}

const ELECTRIC_PIANO_PRESETS: Record<ElectricPianoPresetId, ElectricPianoPreset> = {
  'soft-ep': {
    id: 'soft-ep',
    attackSeconds: 0.018,
    decaySeconds: 0.42,
    sustainLevel: 0.58,
    releaseSeconds: 0.42,
    bodyLevel: 0.72,
    tineLevel: 0.22,
    bellLevel: 0.16,
    modulationIndex: 3.5,
    bellRatio: 2.01,
    bellDecaySeconds: 0.28,
  },
  'bright-ep': {
    id: 'bright-ep',
    attackSeconds: 0.01,
    decaySeconds: 0.32,
    sustainLevel: 0.5,
    releaseSeconds: 0.34,
    bodyLevel: 0.64,
    tineLevel: 0.3,
    bellLevel: 0.26,
    modulationIndex: 5.5,
    bellRatio: 3.01,
    bellDecaySeconds: 0.38,
  },
}

const DEFAULT_VELOCITY = 100
const DEFAULT_AUDITION_DURATION_SECONDS = 0.85
const MIN_AUDITION_DURATION_SECONDS = 0.05
const MAX_AUDITION_DURATION_SECONDS = 2.5
const EMERGENCY_RELEASE_SECONDS = 0.035

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

const getPreset = (presetId: string | undefined): ElectricPianoPreset =>
  presetId === 'bright-ep' ? ELECTRIC_PIANO_PRESETS['bright-ep'] : ELECTRIC_PIANO_PRESETS['soft-ep']

export class ElectricPianoInstrument {
  private readonly context: BaseAudioContext
  private readonly output: AudioNode
  private readonly preset: ElectricPianoPreset
  private readonly attackSeconds: number
  private readonly decaySeconds: number
  private readonly sustainLevel: number
  private readonly releaseSeconds: number
  private readonly voices = new Map<number, ActiveElectricPianoVoice>()
  private readonly auditionVoices = new Set<ActiveElectricPianoVoice>()
  private disposed = false

  constructor(options: ElectricPianoInstrumentOptions) {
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
  ): ActiveElectricPianoVoice {
    const frequency = midiPitchToFrequency(pitch)
    const velocityGain = normalizeVelocity(velocity)
    const velocityRatio = normalizeVelocityRatio(velocity)
    const bodyPeak = velocityGain * this.preset.bodyLevel
    const tinePeak = velocityGain * this.preset.tineLevel
    const bellPeak = velocityGain * this.preset.bellLevel * (0.65 + velocityRatio * 0.6)
    const attackEndTime = startTime + this.attackSeconds
    const decayEndTime = attackEndTime + this.decaySeconds
    const bellEndTime = startTime + this.preset.bellDecaySeconds
    const bodyOscillator = this.context.createOscillator()
    const tineOscillator = this.context.createOscillator()
    const bellOscillator = this.context.createOscillator()
    const modulator = this.context.createOscillator()
    const modulationDepth = this.context.createGain()
    const bodyGain = this.context.createGain()
    const tineGain = this.context.createGain()
    const bellGain = this.context.createGain()
    const sustainBodyGain = bodyPeak * this.sustainLevel
    const sustainTineGain = tinePeak * this.sustainLevel

    bodyOscillator.type = 'sine'
    bodyOscillator.frequency.setValueAtTime(frequency, startTime)
    tineOscillator.type = 'triangle'
    tineOscillator.frequency.setValueAtTime(frequency, startTime)
    bellOscillator.type = 'sine'
    bellOscillator.frequency.setValueAtTime(frequency * this.preset.bellRatio, startTime)
    modulator.type = 'sine'
    modulator.frequency.setValueAtTime(frequency * 2, startTime)
    modulationDepth.gain.setValueAtTime(frequency * this.preset.modulationIndex, startTime)

    modulator.connect(modulationDepth)
    modulationDepth.connect(tineOscillator.frequency)

    this.applySustainEnvelope(
      bodyGain.gain,
      startTime,
      attackEndTime,
      decayEndTime,
      bodyPeak,
      sustainBodyGain
    )
    this.applySustainEnvelope(
      tineGain.gain,
      startTime,
      attackEndTime,
      decayEndTime,
      tinePeak,
      sustainTineGain
    )
    bellGain.gain.setValueAtTime(0, startTime)
    bellGain.gain.linearRampToValueAtTime(bellPeak, startTime + this.attackSeconds * 0.5)
    bellGain.gain.linearRampToValueAtTime(0, bellEndTime)

    bodyOscillator.connect(bodyGain)
    tineOscillator.connect(tineGain)
    bellOscillator.connect(bellGain)
    bodyGain.connect(this.output)
    tineGain.connect(this.output)
    bellGain.connect(this.output)

    const nodes = [
      bodyOscillator,
      tineOscillator,
      bellOscillator,
      modulator,
      modulationDepth,
      bodyGain,
      tineGain,
      bellGain,
    ]

    for (const oscillator of [bodyOscillator, tineOscillator, bellOscillator, modulator]) {
      oscillator.start(startTime)
    }
    bellOscillator.stop(bellEndTime + 0.02)

    const voice: ActiveElectricPianoVoice = {
      nodes,
      bodyGain,
      tineGain,
      bellGain,
      stopTime: Number.POSITIVE_INFINITY,
      sustainBodyGain,
      sustainTineGain,
    }

    bodyOscillator.onended = () => {
      onEnded()
      this.cleanupVoice(voice)
    }

    return voice
  }

  private applySustainEnvelope(
    param: AudioParam,
    startTime: number,
    attackEndTime: number,
    decayEndTime: number,
    peakGain: number,
    sustainGain: number
  ): void {
    param.setValueAtTime(0, startTime)
    param.linearRampToValueAtTime(peakGain, attackEndTime)
    param.linearRampToValueAtTime(sustainGain, decayEndTime)
  }

  private releaseVoice(
    voice: ActiveElectricPianoVoice,
    releaseStartTime: number,
    releaseSeconds: number
  ): void {
    const stopTime = releaseStartTime + releaseSeconds

    for (const [gain, sustainGain] of [
      [voice.bodyGain, voice.sustainBodyGain],
      [voice.tineGain, voice.sustainTineGain],
      [voice.bellGain, 0],
    ] as const) {
      gain.gain.cancelScheduledValues(releaseStartTime)
      gain.gain.setValueAtTime(sustainGain, releaseStartTime)
      gain.gain.linearRampToValueAtTime(0, stopTime)
    }

    for (const node of voice.nodes) {
      node.stop?.(stopTime)
    }
    voice.stopTime = stopTime
  }

  private cleanupVoice(voice: ActiveElectricPianoVoice): void {
    for (const node of voice.nodes) {
      node.disconnect()
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('ElectricPianoInstrument has been disposed')
    }
  }
}

export const electricPianoDefinition: InstrumentDefinition = {
  id: 'electric-piano',
  name: 'Electric Piano',
  metadata: {
    id: 'electric-piano',
    name: 'Electric Piano',
    category: 'keys',
    description:
      'A Rhodes/Wurlitzer-style electric piano with FM tine color, bell overtone, and warm sustain.',
    supportsSustainPedal: false,
    supportsVelocity: true,
    adsr: createAdsr(0.018, 0.42, 0.58, 0.42),
    presets: [
      createPreset('soft-ep', 'Soft EP', {
        presetId: 'soft-ep',
        attackSeconds: 0.018,
        decaySeconds: 0.42,
        sustainLevel: 0.58,
        releaseSeconds: 0.42,
      }),
      createPreset('bright-ep', 'Bright EP', {
        presetId: 'bright-ep',
        attackSeconds: 0.01,
        decaySeconds: 0.32,
        sustainLevel: 0.5,
        releaseSeconds: 0.34,
      }),
    ],
  },
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'electric-piano',
      'Electric Piano',
      false,
      true,
      new ElectricPianoInstrument({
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
