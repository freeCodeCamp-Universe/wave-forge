import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
} from '../../synth/SimpleSynth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset } from '../helpers'
import type { InstrumentDefinition } from '../types'

type LeadPresetId = 'classic-lead' | 'square-lead' | 'saw-lead'

interface LeadInstrumentOptions {
  context: BaseAudioContext
  output: AudioNode
  presetId?: string
  waveform?: OscillatorType
  attackSeconds?: number
  decaySeconds?: number
  sustainLevel?: number
  releaseSeconds?: number
}

interface LeadPreset {
  id: LeadPresetId
  waveform: OscillatorType
  companionWaveform: OscillatorType
  attackSeconds: number
  decaySeconds: number
  sustainLevel: number
  releaseSeconds: number
  mainLevel: number
  companionLevel: number
  detuneCents: number
  octaveOffset: number
}

interface ActiveLeadVoice {
  pitch: number
  oscillators: OscillatorNode[]
  gains: GainNode[]
  stopTime: number
  sustainGains: number[]
}

const LEAD_PRESETS: Record<LeadPresetId, LeadPreset> = {
  'classic-lead': {
    id: 'classic-lead',
    waveform: 'sawtooth',
    companionWaveform: 'square',
    attackSeconds: 0.006,
    decaySeconds: 0.07,
    sustainLevel: 0.68,
    releaseSeconds: 0.11,
    mainLevel: 0.78,
    companionLevel: 0.28,
    detuneCents: 5,
    octaveOffset: 1,
  },
  'square-lead': {
    id: 'square-lead',
    waveform: 'square',
    companionWaveform: 'square',
    attackSeconds: 0.004,
    decaySeconds: 0.05,
    sustainLevel: 0.7,
    releaseSeconds: 0.09,
    mainLevel: 0.82,
    companionLevel: 0.2,
    detuneCents: -4,
    octaveOffset: 0,
  },
  'saw-lead': {
    id: 'saw-lead',
    waveform: 'sawtooth',
    companionWaveform: 'sawtooth',
    attackSeconds: 0.005,
    decaySeconds: 0.06,
    sustainLevel: 0.64,
    releaseSeconds: 0.12,
    mainLevel: 0.8,
    companionLevel: 0.24,
    detuneCents: 7,
    octaveOffset: 0,
  },
}

const DEFAULT_VELOCITY = 100
const DEFAULT_AUDITION_DURATION_SECONDS = 0.75
const MIN_AUDITION_DURATION_SECONDS = 0.05
const MAX_AUDITION_DURATION_SECONDS = 2
const MONO_RETRIGGER_RELEASE_SECONDS = 0.025
const EMERGENCY_RELEASE_SECONDS = 0.03
const OSCILLATOR_STOP_PADDING_SECONDS = 0.02

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

const centsToRatio = (cents: number): number => 2 ** (cents / 1200)

const getPreset = (presetId: string | undefined): LeadPreset => {
  if (presetId === 'square-lead') return LEAD_PRESETS['square-lead']
  if (presetId === 'saw-lead' || presetId === 'bright') return LEAD_PRESETS['saw-lead']
  return LEAD_PRESETS['classic-lead']
}

export class LeadInstrument {
  private readonly context: BaseAudioContext
  private readonly output: AudioNode
  private readonly preset: LeadPreset
  private readonly waveform: OscillatorType
  private readonly attackSeconds: number
  private readonly decaySeconds: number
  private readonly sustainLevel: number
  private readonly releaseSeconds: number
  private activeVoice: ActiveLeadVoice | null = null
  private readonly auditionVoices = new Set<ActiveLeadVoice>()
  private disposed = false

  constructor(options: LeadInstrumentOptions) {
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

    const startTime = Math.max(this.context.currentTime, time)
    if (this.activeVoice && this.activeVoice.stopTime > startTime) {
      this.releaseVoice(this.activeVoice, startTime, MONO_RETRIGGER_RELEASE_SECONDS)
    }

    const voice = this.createVoice(pitch, startTime, velocity, () => {
      if (this.activeVoice === voice) {
        this.activeVoice = null
      }
    })

    this.activeVoice = voice
  }

  noteOff(pitch: number, time = this.context.currentTime): void {
    const voice = this.activeVoice
    if (!voice || voice.pitch !== pitch || Number.isFinite(voice.stopTime)) return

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
    if (this.activeVoice && this.activeVoice.stopTime > startTime) {
      this.releaseVoice(this.activeVoice, startTime, MONO_RETRIGGER_RELEASE_SECONDS)
    }

    const duration = clamp(
      Number.isFinite(durationSeconds) ? durationSeconds : DEFAULT_AUDITION_DURATION_SECONDS,
      MIN_AUDITION_DURATION_SECONDS,
      MAX_AUDITION_DURATION_SECONDS
    )
    const voice = this.createVoice(pitch, startTime, velocity, () => {
      this.auditionVoices.delete(voice)
      if (this.activeVoice === voice) {
        this.activeVoice = null
      }
    })

    this.activeVoice = voice
    this.auditionVoices.add(voice)
    this.releaseVoice(voice, startTime + duration, this.releaseSeconds)
  }

  releaseAll(time = this.context.currentTime): void {
    const releaseStartTime = Math.max(this.context.currentTime, time)

    if (this.activeVoice && !Number.isFinite(this.activeVoice.stopTime)) {
      this.releaseVoice(this.activeVoice, releaseStartTime, EMERGENCY_RELEASE_SECONDS)
    }

    for (const voice of this.auditionVoices) {
      if (voice.stopTime > releaseStartTime) {
        this.releaseVoice(voice, releaseStartTime, EMERGENCY_RELEASE_SECONDS)
      }
    }
  }

  getActiveVoiceCount(): number {
    return (this.activeVoice ? 1 : 0) + this.auditionVoices.size
  }

  dispose(): void {
    if (this.disposed) return

    this.releaseAll()
    if (this.activeVoice) {
      this.cleanupVoice(this.activeVoice)
      this.activeVoice = null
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
  ): ActiveLeadVoice {
    const frequency = midiPitchToFrequency(pitch)
    const velocityGain = normalizeVelocity(velocity)
    const velocityRatio = normalizeVelocityRatio(velocity)
    const attackEndTime = startTime + this.attackSeconds
    const decayEndTime = attackEndTime + this.decaySeconds
    const oscillatorSettings = [
      {
        waveform: this.waveform,
        frequency,
        level: this.preset.mainLevel,
      },
      {
        waveform: this.preset.companionWaveform,
        frequency:
          frequency * 2 ** this.preset.octaveOffset * centsToRatio(this.preset.detuneCents),
        level: this.preset.companionLevel,
      },
    ]
    const oscillators = oscillatorSettings.map((setting) => {
      const oscillator = this.context.createOscillator()
      oscillator.type = setting.waveform
      oscillator.frequency.setValueAtTime(setting.frequency, startTime)
      return oscillator
    })
    const gains = oscillatorSettings.map((setting) => {
      const gain = this.context.createGain()
      const peakGain = velocityGain * setting.level * (0.88 + velocityRatio * 0.18)
      const sustainGain = velocityGain * setting.level * this.sustainLevel

      gain.gain.setValueAtTime(0, startTime)
      gain.gain.linearRampToValueAtTime(peakGain, attackEndTime)
      gain.gain.linearRampToValueAtTime(sustainGain, decayEndTime)
      return gain
    })
    const sustainGains = oscillatorSettings.map(
      (setting) => velocityGain * setting.level * this.sustainLevel
    )

    oscillators.forEach((oscillator, index) => {
      oscillator.connect(gains[index])
      gains[index].connect(this.output)
      oscillator.start(startTime)
    })

    const voice: ActiveLeadVoice = {
      pitch,
      oscillators,
      gains,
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
    voice: ActiveLeadVoice,
    releaseStartTime: number,
    releaseSeconds: number
  ): void {
    const stopTime = releaseStartTime + releaseSeconds

    voice.gains.forEach((gain, index) => {
      gain.gain.cancelScheduledValues(releaseStartTime)
      gain.gain.setValueAtTime(voice.sustainGains[index], releaseStartTime)
      gain.gain.linearRampToValueAtTime(0, stopTime)
    })

    for (const oscillator of voice.oscillators) {
      oscillator.stop(stopTime + OSCILLATOR_STOP_PADDING_SECONDS)
    }
    voice.stopTime = stopTime
  }

  private cleanupVoice(voice: ActiveLeadVoice): void {
    for (const oscillator of voice.oscillators) {
      oscillator.disconnect()
    }
    for (const gain of voice.gains) {
      gain.disconnect()
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('LeadInstrument has been disposed')
    }
  }
}

export const leadDefinition: InstrumentDefinition = {
  id: 'lead',
  name: 'Lead',
  metadata: {
    id: 'lead',
    name: 'Lead',
    category: 'synth',
    description:
      'A focused mono lead synth with classic, square, and saw presets. Legato support can be layered in later.',
    supportsSustainPedal: false,
    supportsVelocity: true,
    defaultWaveform: 'sawtooth',
    adsr: createAdsr(0.006, 0.07, 0.68, 0.11),
    presets: [
      createPreset('classic-lead', 'Classic Lead', {
        presetId: 'classic-lead',
        waveform: 'sawtooth',
        attackSeconds: 0.006,
        decaySeconds: 0.07,
        sustainLevel: 0.68,
        releaseSeconds: 0.11,
      }),
      createPreset('square-lead', 'Square Lead', {
        presetId: 'square-lead',
        waveform: 'square',
        attackSeconds: 0.004,
        decaySeconds: 0.05,
        sustainLevel: 0.7,
        releaseSeconds: 0.09,
      }),
      createPreset('saw-lead', 'Saw Lead', {
        presetId: 'saw-lead',
        waveform: 'sawtooth',
        attackSeconds: 0.005,
        decaySeconds: 0.06,
        sustainLevel: 0.64,
        releaseSeconds: 0.12,
      }),
    ],
  },
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'lead',
      'Lead',
      false,
      true,
      new LeadInstrument({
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
