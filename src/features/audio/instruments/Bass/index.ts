import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
} from '../../synth/SimpleSynth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset } from '../helpers'
import type { InstrumentDefinition } from '../types'

type BassPresetId = 'finger-bass' | 'picked-bass' | 'synth-bass'

interface BassInstrumentOptions {
  context: BaseAudioContext
  output: AudioNode
  presetId?: string
  attackSeconds?: number
  decaySeconds?: number
  sustainLevel?: number
  releaseSeconds?: number
}

interface BassPreset {
  id: BassPresetId
  attackSeconds: number
  decaySeconds: number
  sustainLevel: number
  releaseSeconds: number
  subLevel: number
  bodyLevel: number
  harmonicLevel: number
  attackLevel: number
  bodyWaveform: OscillatorType
  harmonicRatio: number
  attackRatio: number
  attackDecaySeconds: number
}

interface ActiveBassVoice {
  nodes: Array<AudioNode & { stop?: (when?: number) => void }>
  subGain: GainNode
  bodyGain: GainNode
  harmonicGain: GainNode
  attackGain: GainNode
  stopTime: number
  sustainSubGain: number
  sustainBodyGain: number
  sustainHarmonicGain: number
}

const BASS_PRESETS: Record<BassPresetId, BassPreset> = {
  'finger-bass': {
    id: 'finger-bass',
    attackSeconds: 0.008,
    decaySeconds: 0.18,
    sustainLevel: 0.72,
    releaseSeconds: 0.12,
    subLevel: 0.78,
    bodyLevel: 0.38,
    harmonicLevel: 0.12,
    attackLevel: 0.1,
    bodyWaveform: 'triangle',
    harmonicRatio: 2,
    attackRatio: 3,
    attackDecaySeconds: 0.055,
  },
  'picked-bass': {
    id: 'picked-bass',
    attackSeconds: 0.004,
    decaySeconds: 0.14,
    sustainLevel: 0.62,
    releaseSeconds: 0.1,
    subLevel: 0.68,
    bodyLevel: 0.42,
    harmonicLevel: 0.2,
    attackLevel: 0.2,
    bodyWaveform: 'triangle',
    harmonicRatio: 2,
    attackRatio: 4,
    attackDecaySeconds: 0.04,
  },
  'synth-bass': {
    id: 'synth-bass',
    attackSeconds: 0.003,
    decaySeconds: 0.1,
    sustainLevel: 0.82,
    releaseSeconds: 0.09,
    subLevel: 0.82,
    bodyLevel: 0.5,
    harmonicLevel: 0.16,
    attackLevel: 0.06,
    bodyWaveform: 'sawtooth',
    harmonicRatio: 2,
    attackRatio: 2,
    attackDecaySeconds: 0.035,
  },
}

const DEFAULT_VELOCITY = 100
const DEFAULT_AUDITION_DURATION_SECONDS = 0.65
const MIN_AUDITION_DURATION_SECONDS = 0.04
const MAX_AUDITION_DURATION_SECONDS = 2.5
const EMERGENCY_RELEASE_SECONDS = 0.035

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

const getPreset = (presetId: string | undefined): BassPreset =>
  presetId === 'picked-bass'
    ? BASS_PRESETS['picked-bass']
    : presetId === 'synth-bass'
      ? BASS_PRESETS['synth-bass']
      : BASS_PRESETS['finger-bass']

export class BassInstrument {
  private readonly context: BaseAudioContext
  private readonly output: AudioNode
  private readonly preset: BassPreset
  private readonly attackSeconds: number
  private readonly decaySeconds: number
  private readonly sustainLevel: number
  private readonly releaseSeconds: number
  private readonly voices = new Map<number, ActiveBassVoice>()
  private readonly auditionVoices = new Set<ActiveBassVoice>()
  private disposed = false

  constructor(options: BassInstrumentOptions) {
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
  ): ActiveBassVoice {
    const frequency = midiPitchToFrequency(pitch)
    const velocityGain = normalizeVelocity(velocity)
    const velocityRatio = normalizeVelocityRatio(velocity)
    const subPeak = velocityGain * this.preset.subLevel
    const bodyPeak = velocityGain * this.preset.bodyLevel
    const harmonicPeak = velocityGain * this.preset.harmonicLevel * (0.65 + velocityRatio * 0.55)
    const attackPeak = velocityGain * this.preset.attackLevel * (0.45 + velocityRatio)
    const attackEndTime = startTime + this.attackSeconds
    const decayEndTime = attackEndTime + this.decaySeconds
    const attackLayerEndTime = startTime + this.preset.attackDecaySeconds
    const subOscillator = this.context.createOscillator()
    const bodyOscillator = this.context.createOscillator()
    const harmonicOscillator = this.context.createOscillator()
    const attackOscillator = this.context.createOscillator()
    const subGain = this.context.createGain()
    const bodyGain = this.context.createGain()
    const harmonicGain = this.context.createGain()
    const attackGain = this.context.createGain()
    const sustainSubGain = subPeak * this.sustainLevel
    const sustainBodyGain = bodyPeak * this.sustainLevel
    const sustainHarmonicGain = harmonicPeak * this.sustainLevel * 0.7

    subOscillator.type = 'sine'
    subOscillator.frequency.setValueAtTime(frequency / 2, startTime)
    bodyOscillator.type = this.preset.bodyWaveform
    bodyOscillator.frequency.setValueAtTime(frequency, startTime)
    harmonicOscillator.type = 'triangle'
    harmonicOscillator.frequency.setValueAtTime(frequency * this.preset.harmonicRatio, startTime)
    attackOscillator.type = 'triangle'
    attackOscillator.frequency.setValueAtTime(frequency * this.preset.attackRatio, startTime)

    this.applySustainEnvelope(
      subGain.gain,
      startTime,
      attackEndTime,
      decayEndTime,
      subPeak,
      sustainSubGain
    )
    this.applySustainEnvelope(
      bodyGain.gain,
      startTime,
      attackEndTime,
      decayEndTime,
      bodyPeak,
      sustainBodyGain
    )
    this.applySustainEnvelope(
      harmonicGain.gain,
      startTime,
      attackEndTime,
      decayEndTime,
      harmonicPeak,
      sustainHarmonicGain
    )
    attackGain.gain.setValueAtTime(0, startTime)
    attackGain.gain.linearRampToValueAtTime(attackPeak, startTime + this.attackSeconds * 0.65)
    attackGain.gain.linearRampToValueAtTime(0, attackLayerEndTime)

    subOscillator.connect(subGain)
    bodyOscillator.connect(bodyGain)
    harmonicOscillator.connect(harmonicGain)
    attackOscillator.connect(attackGain)
    subGain.connect(this.output)
    bodyGain.connect(this.output)
    harmonicGain.connect(this.output)
    attackGain.connect(this.output)

    const nodes = [
      subOscillator,
      bodyOscillator,
      harmonicOscillator,
      attackOscillator,
      subGain,
      bodyGain,
      harmonicGain,
      attackGain,
    ]

    for (const oscillator of [
      subOscillator,
      bodyOscillator,
      harmonicOscillator,
      attackOscillator,
    ]) {
      oscillator.start(startTime)
    }
    attackOscillator.stop(attackLayerEndTime + 0.02)

    const voice: ActiveBassVoice = {
      nodes,
      subGain,
      bodyGain,
      harmonicGain,
      attackGain,
      stopTime: Number.POSITIVE_INFINITY,
      sustainSubGain,
      sustainBodyGain,
      sustainHarmonicGain,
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
    voice: ActiveBassVoice,
    releaseStartTime: number,
    releaseSeconds: number
  ): void {
    const stopTime = releaseStartTime + releaseSeconds

    for (const [gain, sustainGain] of [
      [voice.subGain, voice.sustainSubGain],
      [voice.bodyGain, voice.sustainBodyGain],
      [voice.harmonicGain, voice.sustainHarmonicGain],
      [voice.attackGain, 0],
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

  private cleanupVoice(voice: ActiveBassVoice): void {
    for (const node of voice.nodes) {
      node.disconnect()
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('BassInstrument has been disposed')
    }
  }
}

export const bassDefinition: InstrumentDefinition = {
  id: 'bass',
  name: 'Bass',
  metadata: {
    id: 'bass',
    name: 'Bass',
    category: 'bass',
    description:
      'A velocity-responsive bass instrument focused on fast attack, sub weight, and low harmonics.',
    supportsSustainPedal: false,
    supportsVelocity: true,
    adsr: createAdsr(0.008, 0.18, 0.72, 0.12),
    presets: [
      createPreset('finger-bass', 'Finger Bass', {
        presetId: 'finger-bass',
        attackSeconds: 0.008,
        decaySeconds: 0.18,
        sustainLevel: 0.72,
        releaseSeconds: 0.12,
      }),
      createPreset('picked-bass', 'Picked Bass', {
        presetId: 'picked-bass',
        attackSeconds: 0.004,
        decaySeconds: 0.14,
        sustainLevel: 0.62,
        releaseSeconds: 0.1,
      }),
      createPreset('synth-bass', 'Synth Bass', {
        presetId: 'synth-bass',
        attackSeconds: 0.003,
        decaySeconds: 0.1,
        sustainLevel: 0.82,
        releaseSeconds: 0.09,
      }),
    ],
  },
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'bass',
      'Bass',
      false,
      true,
      new BassInstrument({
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
