import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
} from '../../synth/SimpleSynth'
import { InstrumentAdapter } from '../InstrumentAdapter'
import { createAdsr, createPreset } from '../helpers'
import type { InstrumentDefinition } from '../types'

type StringsPresetId = 'warm-strings' | 'studio-strings' | 'soft-ensemble'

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
  waveforms: OscillatorType[]
  oscillatorLevels: number[]
  detuneCents: number[]
  panPositions: number[]
  vibratoRates: number[]
  vibratoDepthCents: number
  filterOnsetHz: number
  filterSustainHz: number
  filterQ: number
  onsetLevel: number
  phaseOffsetsSeconds: number[]
}

interface ActiveStringsVoice {
  nodes: Array<AudioNode & { stop?: (when?: number) => void }>
  voiceGains: GainNode[]
  stopTime: number
  sustainGains: number[]
}

const STRINGS_PRESETS: Record<StringsPresetId, StringsPreset> = {
  'warm-strings': {
    id: 'warm-strings',
    attackSeconds: 0.48,
    decaySeconds: 0.42,
    sustainLevel: 0.86,
    releaseSeconds: 1.35,
    waveforms: ['sawtooth', 'triangle', 'sawtooth', 'triangle'],
    oscillatorLevels: [0.2, 0.24, 0.22, 0.18],
    detuneCents: [-6, -2, 2.5, 6.5],
    panPositions: [-0.32, -0.12, 0.12, 0.32],
    vibratoRates: [4.7, 5.05, 4.9, 5.2],
    vibratoDepthCents: 3.1,
    filterOnsetHz: 5200,
    filterSustainHz: 2850,
    filterQ: 0.62,
    onsetLevel: 0.18,
    phaseOffsetsSeconds: [0, 0.003, 0.005, 0.0015],
  },
  'studio-strings': {
    id: 'studio-strings',
    attackSeconds: 0.36,
    decaySeconds: 0.32,
    sustainLevel: 0.8,
    releaseSeconds: 1,
    waveforms: ['sawtooth', 'sawtooth', 'triangle', 'sawtooth'],
    oscillatorLevels: [0.22, 0.22, 0.2, 0.16],
    detuneCents: [-5, -1.5, 2, 5.5],
    panPositions: [-0.26, -0.08, 0.1, 0.28],
    vibratoRates: [4.95, 5.25, 4.8, 5.12],
    vibratoDepthCents: 2.4,
    filterOnsetHz: 6200,
    filterSustainHz: 3400,
    filterQ: 0.58,
    onsetLevel: 0.24,
    phaseOffsetsSeconds: [0, 0.002, 0.0045, 0.001],
  },
  'soft-ensemble': {
    id: 'soft-ensemble',
    attackSeconds: 0.68,
    decaySeconds: 0.55,
    sustainLevel: 0.9,
    releaseSeconds: 1.75,
    waveforms: ['triangle', 'sawtooth', 'triangle', 'sawtooth'],
    oscillatorLevels: [0.18, 0.2, 0.22, 0.17],
    detuneCents: [-4.5, -1, 1.5, 4.8],
    panPositions: [-0.24, -0.08, 0.1, 0.25],
    vibratoRates: [4.55, 4.82, 4.7, 4.95],
    vibratoDepthCents: 2,
    filterOnsetHz: 4300,
    filterSustainHz: 2350,
    filterQ: 0.7,
    onsetLevel: 0.12,
    phaseOffsetsSeconds: [0, 0.004, 0.002, 0.006],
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

const hashUnit = (value: number): number => {
  const x = Math.sin(value) * 10000
  return x - Math.floor(x)
}

const humanize = (pitch: number, startTime: number, index: number, salt: number): number =>
  hashUnit(pitch * 12.9898 + startTime * 78.233 + index * 37.719 + salt) * 2 - 1

const setAudioParamValue = (
  param: AudioParam | { value: number; setValueAtTime?: (value: number, time: number) => void },
  value: number,
  time: number
): void => {
  if (typeof param.setValueAtTime === 'function') {
    param.setValueAtTime(value, time)
    return
  }

  param.value = value
}

const createStereoOutputNode = (
  context: BaseAudioContext,
  panPosition: number,
  startTime: number
): AudioNode => {
  const maybeStereoContext = context as BaseAudioContext & {
    createStereoPanner?: () => StereoPannerNode
  }

  if (typeof maybeStereoContext.createStereoPanner === 'function') {
    const panner = maybeStereoContext.createStereoPanner()
    setAudioParamValue(panner.pan, panPosition, startTime)
    return panner
  }

  return context.createGain()
}

const getPreset = (presetId: string | undefined): StringsPreset => {
  if (presetId === 'studio-strings') return STRINGS_PRESETS['studio-strings']
  if (presetId === 'soft-ensemble') return STRINGS_PRESETS['soft-ensemble']
  return STRINGS_PRESETS['warm-strings']
}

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
    const noteAttackSeconds = this.attackSeconds * (1 + humanize(pitch, startTime, 0, 11.1) * 0.1)
    const attackEndTime = startTime + Math.max(0.08, noteAttackSeconds)
    const onsetEndTime = startTime + Math.min(0.08, Math.max(0.025, noteAttackSeconds * 0.18))
    const decayEndTime = attackEndTime + this.decaySeconds
    const filterSettleTime = attackEndTime + this.decaySeconds * 0.55
    const oscillators = this.preset.detuneCents.map((detuneCents, index) => {
      const oscillator = this.context.createOscillator()
      const detuneHumanization = humanize(pitch, startTime, index, 23.7) * 0.9
      oscillator.type = this.preset.waveforms[index] ?? 'sawtooth'
      oscillator.frequency.setValueAtTime(
        frequency * centsToRatio(detuneCents + detuneHumanization),
        startTime
      )
      return oscillator
    })
    const vibratoOscillators = this.preset.vibratoRates.map((rate, index) => {
      const oscillator = this.context.createOscillator()
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(
        Math.max(0.1, rate + humanize(pitch, startTime, index, 41.3) * 0.18),
        startTime
      )
      return oscillator
    })
    const vibratoDepths = vibratoOscillators.map((_, index) => {
      const gain = this.context.createGain()
      const depthCents =
        this.preset.vibratoDepthCents *
        (0.78 + velocityRatio * 0.12 + humanize(pitch, startTime, index, 53.9) * 0.16)
      gain.gain.setValueAtTime((frequency * depthCents) / 1200, startTime)
      return gain
    })
    const voiceGains = oscillators.map(() => this.context.createGain())
    const filters = oscillators.map(() => {
      const filter = this.context.createBiquadFilter()
      filter.type = 'lowpass'
      setAudioParamValue(filter.Q, this.preset.filterQ, startTime)
      return filter
    })
    const panners = this.preset.panPositions.map((panPosition, index) => {
      const panner = createStereoOutputNode(
        this.context,
        clamp(panPosition + humanize(pitch, startTime, index, 67.5) * 0.045, -0.45, 0.45),
        startTime
      )
      return panner
    })
    const sustainGains = this.preset.oscillatorLevels.map(
      (level) => velocityGain * level * this.sustainLevel
    )

    voiceGains.forEach((gain, index) => {
      const peakGain =
        velocityGain *
        this.preset.oscillatorLevels[index] *
        (0.86 + velocityRatio * 0.16 + humanize(pitch, startTime, index, 79.1) * 0.035)
      const onsetGain = peakGain * this.preset.onsetLevel
      gain.gain.setValueAtTime(0, startTime)
      gain.gain.linearRampToValueAtTime(onsetGain, onsetEndTime)
      gain.gain.linearRampToValueAtTime(peakGain, attackEndTime)
      gain.gain.linearRampToValueAtTime(sustainGains[index], decayEndTime)
    })

    filters.forEach((filter) => {
      filter.frequency.setValueAtTime(
        this.preset.filterOnsetHz * (0.9 + velocityRatio * 0.2),
        startTime
      )
      filter.frequency.linearRampToValueAtTime(this.preset.filterSustainHz, filterSettleTime)
    })

    oscillators.forEach((oscillator, index) => {
      vibratoOscillators[index].connect(vibratoDepths[index])
      vibratoDepths[index].connect(oscillator.frequency)
      oscillator.connect(voiceGains[index])
      voiceGains[index].connect(filters[index])
      filters[index].connect(panners[index])
      panners[index].connect(this.output)
      vibratoOscillators[index].start(startTime)
      oscillator.start(startTime + this.preset.phaseOffsetsSeconds[index])
    })

    const nodes = [
      ...oscillators,
      ...vibratoOscillators,
      ...vibratoDepths,
      ...voiceGains,
      ...filters,
      ...panners,
    ]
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
      'A synthesized chamber string ensemble with bowed attacks, mellow low-pass filtering, subtle vibrato, humanized detune, and a modest stereo section spread.',
    supportsSustainPedal: false,
    supportsVelocity: true,
    adsr: createAdsr(0.48, 0.42, 0.86, 1.35),
    presets: [
      createPreset('warm-strings', 'Warm Strings', {
        presetId: 'warm-strings',
        attackSeconds: 0.48,
        decaySeconds: 0.42,
        sustainLevel: 0.86,
        releaseSeconds: 1.35,
      }),
      createPreset('studio-strings', 'Studio Strings', {
        presetId: 'studio-strings',
        attackSeconds: 0.36,
        decaySeconds: 0.32,
        sustainLevel: 0.8,
        releaseSeconds: 1,
      }),
      createPreset('soft-ensemble', 'Soft Ensemble', {
        presetId: 'soft-ensemble',
        attackSeconds: 0.68,
        decaySeconds: 0.55,
        sustainLevel: 0.9,
        releaseSeconds: 1.75,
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
