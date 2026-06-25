import { midiPitchToFrequency } from '../../synth/SimpleSynth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset } from '../helpers'
import type { InstrumentDefinition } from '../types'

type OrganPresetId = 'classic-drawbar' | 'full-drawbar'

interface OrganInstrumentOptions {
  context: BaseAudioContext
  output: AudioNode
  presetId?: string
  releaseSeconds?: number
}

interface OrganPreset {
  id: OrganPresetId
  releaseSeconds: number
  harmonicLevels: number[]
}

interface ActiveOrganVoice {
  oscillators: OscillatorNode[]
  gains: GainNode[]
  releaseLevels: number[]
  stopTime: number
}

const ORGAN_HARMONIC_RATIOS = [0.5, 1, 1.5, 2, 3, 4, 5, 6]

const ORGAN_PRESETS: Record<OrganPresetId, OrganPreset> = {
  'classic-drawbar': {
    id: 'classic-drawbar',
    releaseSeconds: 0.08,
    harmonicLevels: [0.42, 0.82, 0.18, 0.34, 0.16, 0.11, 0.08, 0.06],
  },
  'full-drawbar': {
    id: 'full-drawbar',
    releaseSeconds: 0.1,
    harmonicLevels: [0.5, 0.9, 0.32, 0.46, 0.26, 0.2, 0.14, 0.1],
  },
}

const DEFAULT_VELOCITY = 100
const DEFAULT_AUDITION_DURATION_SECONDS = 0.9
const MIN_AUDITION_DURATION_SECONDS = 0.05
const MAX_AUDITION_DURATION_SECONDS = 3
const KEY_CLICK_SECONDS = 0.004
const EMERGENCY_RELEASE_SECONDS = 0.03
const OSCILLATOR_STOP_PADDING_SECONDS = 0.02

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

const getPreset = (presetId: string | undefined): OrganPreset =>
  presetId === 'full-drawbar' ? ORGAN_PRESETS['full-drawbar'] : ORGAN_PRESETS['classic-drawbar']

export class OrganInstrument {
  private readonly context: BaseAudioContext
  private readonly output: AudioNode
  private readonly preset: OrganPreset
  private readonly releaseSeconds: number
  private readonly voices = new Map<number, ActiveOrganVoice>()
  private readonly auditionVoices = new Set<ActiveOrganVoice>()
  private disposed = false

  constructor(options: OrganInstrumentOptions) {
    this.context = options.context
    this.output = options.output
    this.preset = getPreset(options.presetId)
    this.releaseSeconds = Math.max(0.001, options.releaseSeconds ?? this.preset.releaseSeconds)
  }

  noteOn(_pitch: number, time = this.context.currentTime, _velocity = DEFAULT_VELOCITY): void {
    this.assertNotDisposed()
    this.noteOff(_pitch, time)

    const startTime = Math.max(this.context.currentTime, time)
    const voice = this.createVoice(_pitch, startTime, () => {
      if (this.voices.get(_pitch) === voice) {
        this.voices.delete(_pitch)
      }
    })

    this.voices.set(_pitch, voice)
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
    const voice = this.createVoice(pitch, startTime, () => {
      this.auditionVoices.delete(voice)
    })

    this.auditionVoices.add(voice)
    this.releaseVoice(voice, startTime + duration, this.releaseSeconds)
    void velocity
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

  private createVoice(pitch: number, startTime: number, onEnded: () => void): ActiveOrganVoice {
    const frequency = midiPitchToFrequency(pitch)
    const oscillators = ORGAN_HARMONIC_RATIOS.map((ratio) => {
      const oscillator = this.context.createOscillator()
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(frequency * ratio, startTime)
      return oscillator
    })
    const gains = this.preset.harmonicLevels.map((level) => {
      const gain = this.context.createGain()
      gain.gain.setValueAtTime(0, startTime)
      gain.gain.linearRampToValueAtTime(level, startTime + KEY_CLICK_SECONDS)
      return gain
    })

    oscillators.forEach((oscillator, index) => {
      oscillator.connect(gains[index])
      gains[index].connect(this.output)
      oscillator.start(startTime)
    })

    const voice: ActiveOrganVoice = {
      oscillators,
      gains,
      releaseLevels: this.preset.harmonicLevels,
      stopTime: Number.POSITIVE_INFINITY,
    }

    oscillators[0].onended = () => {
      onEnded()
      this.cleanupVoice(voice)
    }

    return voice
  }

  private releaseVoice(
    voice: ActiveOrganVoice,
    releaseStartTime: number,
    releaseSeconds: number
  ): void {
    const stopTime = releaseStartTime + releaseSeconds

    voice.gains.forEach((gain, index) => {
      gain.gain.cancelScheduledValues(releaseStartTime)
      gain.gain.setValueAtTime(voice.releaseLevels[index], releaseStartTime)
      gain.gain.linearRampToValueAtTime(0, stopTime)
    })

    for (const oscillator of voice.oscillators) {
      oscillator.stop(stopTime + OSCILLATOR_STOP_PADDING_SECONDS)
    }
    voice.stopTime = stopTime
  }

  private cleanupVoice(voice: ActiveOrganVoice): void {
    for (const oscillator of voice.oscillators) {
      oscillator.disconnect()
    }
    for (const gain of voice.gains) {
      gain.disconnect()
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('OrganInstrument has been disposed')
    }
  }
}

export const organDefinition: InstrumentDefinition = {
  id: 'organ',
  name: 'Organ',
  metadata: {
    id: 'organ',
    name: 'Organ',
    category: 'keys',
    description:
      'A Hammond-inspired additive organ with drawbar-style harmonics and steady keying. Rotary speaker support can be added after the instrument layer.',
    supportsSustainPedal: false,
    supportsVelocity: false,
    adsr: createAdsr(0.004, 0, 1, 0.08),
    presets: [
      createPreset('classic-drawbar', 'Classic Drawbar', {
        presetId: 'classic-drawbar',
        attackSeconds: 0.004,
        decaySeconds: 0,
        sustainLevel: 1,
        releaseSeconds: 0.08,
      }),
      createPreset('full-drawbar', 'Full Drawbar', {
        presetId: 'full-drawbar',
        attackSeconds: 0.004,
        decaySeconds: 0,
        sustainLevel: 1,
        releaseSeconds: 0.1,
      }),
    ],
  },
  createInstrument: ({ context, output, settings }) =>
    new InstrumentAdapter(
      'organ',
      'Organ',
      false,
      false,
      new OrganInstrument({
        context,
        output,
        presetId: settings?.presetId,
        releaseSeconds: settings?.releaseSeconds,
      })
    ),
}
