import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
} from '../../synth/SimpleSynth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset } from '../helpers'
import type { InstrumentDefinition } from '../types'

type GrandPianoPresetId = 'concert-grand' | 'bright-grand'

interface GrandPianoInstrumentOptions {
  context: BaseAudioContext
  output: AudioNode
  presetId?: string
  attackSeconds?: number
  decaySeconds?: number
  sustainLevel?: number
  releaseSeconds?: number
}

interface GrandPianoPreset {
  id: GrandPianoPresetId
  attackSeconds: number
  decaySeconds: number
  sustainLevel: number
  releaseSeconds: number
  hammerLevel: number
  stringLevel: number
  detuneCents: number
  resonanceLevel: number
  resonanceRatio: number
  resonanceDecaySeconds: number
}

interface ActiveGrandPianoVoice {
  nodes: Array<AudioNode & { stop?: (when?: number) => void }>
  stringGains: GainNode[]
  resonanceGain: GainNode
  hammerGain: GainNode
  stopTime: number
  sustainStringGain: number
}

const GRAND_PIANO_PRESETS: Record<GrandPianoPresetId, GrandPianoPreset> = {
  'concert-grand': {
    id: 'concert-grand',
    attackSeconds: 0.004,
    decaySeconds: 0.9,
    sustainLevel: 0.22,
    releaseSeconds: 0.28,
    hammerLevel: 0.08,
    stringLevel: 0.68,
    detuneCents: 3.2,
    resonanceLevel: 0.18,
    resonanceRatio: 2,
    resonanceDecaySeconds: 1.25,
  },
  'bright-grand': {
    id: 'bright-grand',
    attackSeconds: 0.002,
    decaySeconds: 0.65,
    sustainLevel: 0.18,
    releaseSeconds: 0.22,
    hammerLevel: 0.12,
    stringLevel: 0.64,
    detuneCents: 4.5,
    resonanceLevel: 0.24,
    resonanceRatio: 3,
    resonanceDecaySeconds: 0.95,
  },
}

const DEFAULT_VELOCITY = 100
const DEFAULT_AUDITION_DURATION_SECONDS = 0.9
const MIN_AUDITION_DURATION_SECONDS = 0.05
const MAX_AUDITION_DURATION_SECONDS = 3
const HAMMER_ATTACK_SECONDS = 0.006
const HAMMER_DECAY_SECONDS = 0.045
const EMERGENCY_RELEASE_SECONDS = 0.04

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

const centsToRatio = (cents: number): number => 2 ** (cents / 1200)

const getPreset = (presetId: string | undefined): GrandPianoPreset =>
  presetId === 'bright-grand'
    ? GRAND_PIANO_PRESETS['bright-grand']
    : GRAND_PIANO_PRESETS['concert-grand']

export class GrandPianoInstrument {
  private readonly context: BaseAudioContext
  private readonly output: AudioNode
  private readonly preset: GrandPianoPreset
  private readonly attackSeconds: number
  private readonly decaySeconds: number
  private readonly sustainLevel: number
  private readonly releaseSeconds: number
  private readonly voices = new Map<number, ActiveGrandPianoVoice>()
  private readonly auditionVoices = new Set<ActiveGrandPianoVoice>()
  private disposed = false

  constructor(options: GrandPianoInstrumentOptions) {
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
  ): ActiveGrandPianoVoice {
    const frequency = midiPitchToFrequency(pitch)
    const velocityGain = normalizeVelocity(velocity)
    const velocityRatio = normalizeVelocityRatio(velocity)
    const hammerPeak = velocityGain * this.preset.hammerLevel * (0.55 + velocityRatio)
    const stringPeak = velocityGain * this.preset.stringLevel
    const resonancePeak = velocityGain * this.preset.resonanceLevel * (0.5 + velocityRatio * 0.7)
    const attackEndTime = startTime + this.attackSeconds
    const decayEndTime = attackEndTime + this.decaySeconds
    const resonanceEndTime = startTime + this.preset.resonanceDecaySeconds
    const stringFrequencies = [
      frequency / centsToRatio(this.preset.detuneCents),
      frequency,
      frequency * centsToRatio(this.preset.detuneCents),
    ]
    const stringOscillators = stringFrequencies.map((stringFrequency, index) => {
      const oscillator = this.context.createOscillator()
      oscillator.type = index === 1 ? 'triangle' : 'sine'
      oscillator.frequency.setValueAtTime(stringFrequency, startTime)
      return oscillator
    })
    const resonanceOscillator = this.context.createOscillator()
    const hammerOscillator = this.context.createOscillator()
    const stringGains = stringOscillators.map(() => this.context.createGain())
    const resonanceGain = this.context.createGain()
    const hammerGain = this.context.createGain()
    const sustainStringGain = stringPeak * this.sustainLevel

    resonanceOscillator.type = 'sine'
    resonanceOscillator.frequency.setValueAtTime(frequency * this.preset.resonanceRatio, startTime)
    hammerOscillator.type = 'triangle'
    hammerOscillator.frequency.setValueAtTime(frequency * 4, startTime)

    for (const [index, gain] of stringGains.entries()) {
      const voiceLevel = index === 1 ? stringPeak : stringPeak * 0.54
      gain.gain.setValueAtTime(0, startTime)
      gain.gain.linearRampToValueAtTime(voiceLevel, attackEndTime)
      gain.gain.linearRampToValueAtTime(
        index === 1 ? sustainStringGain : sustainStringGain * 0.45,
        decayEndTime
      )
    }

    resonanceGain.gain.setValueAtTime(0, startTime)
    resonanceGain.gain.linearRampToValueAtTime(resonancePeak, attackEndTime + 0.01)
    resonanceGain.gain.linearRampToValueAtTime(0, resonanceEndTime)
    hammerGain.gain.setValueAtTime(0, startTime)
    hammerGain.gain.linearRampToValueAtTime(hammerPeak, startTime + HAMMER_ATTACK_SECONDS)
    hammerGain.gain.linearRampToValueAtTime(0, startTime + HAMMER_DECAY_SECONDS)

    stringOscillators.forEach((oscillator, index) => {
      oscillator.connect(stringGains[index])
      stringGains[index].connect(this.output)
    })
    resonanceOscillator.connect(resonanceGain)
    hammerOscillator.connect(hammerGain)
    resonanceGain.connect(this.output)
    hammerGain.connect(this.output)

    const nodes = [
      ...stringOscillators,
      resonanceOscillator,
      hammerOscillator,
      ...stringGains,
      resonanceGain,
      hammerGain,
    ]

    for (const oscillator of [...stringOscillators, resonanceOscillator, hammerOscillator]) {
      oscillator.start(startTime)
    }
    hammerOscillator.stop(startTime + HAMMER_DECAY_SECONDS + 0.01)
    resonanceOscillator.stop(resonanceEndTime + 0.02)

    const voice: ActiveGrandPianoVoice = {
      nodes,
      stringGains,
      resonanceGain,
      hammerGain,
      stopTime: Number.POSITIVE_INFINITY,
      sustainStringGain,
    }

    stringOscillators[1].onended = () => {
      onEnded()
      this.cleanupVoice(voice)
    }

    return voice
  }

  private releaseVoice(
    voice: ActiveGrandPianoVoice,
    releaseStartTime: number,
    releaseSeconds: number
  ): void {
    const stopTime = releaseStartTime + releaseSeconds

    for (const [index, gain] of voice.stringGains.entries()) {
      const sustainGain = index === 1 ? voice.sustainStringGain : voice.sustainStringGain * 0.45
      gain.gain.cancelScheduledValues(releaseStartTime)
      gain.gain.setValueAtTime(sustainGain, releaseStartTime)
      gain.gain.linearRampToValueAtTime(0, stopTime)
    }

    for (const gain of [voice.resonanceGain, voice.hammerGain]) {
      gain.gain.cancelScheduledValues(releaseStartTime)
      gain.gain.setValueAtTime(0, releaseStartTime)
      gain.gain.linearRampToValueAtTime(0, stopTime)
    }

    for (const node of voice.nodes) {
      node.stop?.(stopTime)
    }
    voice.stopTime = stopTime
  }

  private cleanupVoice(voice: ActiveGrandPianoVoice): void {
    for (const node of voice.nodes) {
      node.disconnect()
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('GrandPianoInstrument has been disposed')
    }
  }
}

export const grandPianoDefinition: InstrumentDefinition = {
  id: 'grand-piano',
  name: 'Grand Piano',
  metadata: {
    id: 'grand-piano',
    name: 'Grand Piano',
    category: 'keys',
    description:
      'A lightweight hybrid grand piano with hammer attack, detuned string decay, resonance, and velocity response.',
    supportsSustainPedal: false,
    supportsVelocity: true,
    adsr: createAdsr(0.004, 0.9, 0.22, 0.28),
    presets: [
      createPreset('concert-grand', 'Concert Grand', {
        presetId: 'concert-grand',
        attackSeconds: 0.004,
        decaySeconds: 0.9,
        sustainLevel: 0.22,
        releaseSeconds: 0.28,
      }),
      createPreset('bright-grand', 'Bright Grand', {
        presetId: 'bright-grand',
        attackSeconds: 0.002,
        decaySeconds: 0.65,
        sustainLevel: 0.18,
        releaseSeconds: 0.22,
      }),
    ],
  },
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'grand-piano',
      'Grand Piano',
      false,
      true,
      new GrandPianoInstrument({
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
