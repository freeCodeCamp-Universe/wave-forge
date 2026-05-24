export type SimpleSynthWaveform = OscillatorType

export interface SimpleSynthOptions {
  context?: BaseAudioContext
  output?: AudioNode
  waveform?: SimpleSynthWaveform
  attackSeconds?: number
  decaySeconds?: number
  sustainLevel?: number
  releaseSeconds?: number
  emergencyReleaseSeconds?: number
}

interface ActiveVoice {
  oscillator: OscillatorNode
  gain: GainNode
  stopTime: number
  sustainGain: number
}

const DEFAULT_ATTACK_SECONDS = 0.01
const DEFAULT_DECAY_SECONDS = 0.05
const DEFAULT_SUSTAIN_LEVEL = 0.8
const DEFAULT_RELEASE_SECONDS = 0.2
const DEFAULT_EMERGENCY_RELEASE_SECONDS = 0.03
const DEFAULT_WAVEFORM: SimpleSynthWaveform = 'triangle'
const DEFAULT_MIDI_VELOCITY = 100
const DEFAULT_AUDITION_DURATION_SECONDS = 0.75
const MIN_AUDITION_DURATION_SECONDS = 0.05
const MAX_AUDITION_DURATION_SECONDS = 2
const MIN_VELOCITY_GAIN = 0.02
const MAX_VELOCITY_GAIN = 0.9
const VELOCITY_CURVE_POWER = 2

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

export const midiPitchToFrequency = (pitch: number): number => 440 * 2 ** ((pitch - 69) / 12)

export const normalizeVelocityRatio = (velocity = DEFAULT_MIDI_VELOCITY): number => {
  if (!Number.isFinite(velocity)) {
    return DEFAULT_MIDI_VELOCITY / 127
  }

  if (velocity > 0 && velocity < 1) {
    return clamp(velocity, 0, 1)
  }

  return clamp(velocity, 1, 127) / 127
}

export const normalizeVelocity = (velocity = DEFAULT_MIDI_VELOCITY): number => {
  const normalizedVelocity = normalizeVelocityRatio(velocity)
  const curvedVelocity = normalizedVelocity ** VELOCITY_CURVE_POWER
  return MIN_VELOCITY_GAIN + curvedVelocity * (MAX_VELOCITY_GAIN - MIN_VELOCITY_GAIN)
}

export class SimpleSynth {
  private readonly context: BaseAudioContext
  private readonly output: AudioNode
  private readonly ownsOutput: boolean
  private readonly waveform: SimpleSynthWaveform
  private readonly attackSeconds: number
  private readonly decaySeconds: number
  private readonly sustainLevel: number
  private readonly releaseSeconds: number
  private readonly emergencyReleaseSeconds: number
  private readonly voices = new Map<number, ActiveVoice>()
  private readonly auditionVoices = new Set<ActiveVoice>()
  private disposed = false

  constructor(options: SimpleSynthOptions = {}) {
    const AudioContextConstructor =
      window.AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    this.context = options.context ?? new AudioContextConstructor()
    this.output = options.output ?? this.context.createGain()
    this.ownsOutput = !options.output
    if (!options.output) {
      this.output.connect(this.context.destination)
    }
    this.waveform = options.waveform ?? DEFAULT_WAVEFORM
    this.attackSeconds = Math.max(0.001, options.attackSeconds ?? DEFAULT_ATTACK_SECONDS)
    this.decaySeconds = Math.max(0, options.decaySeconds ?? DEFAULT_DECAY_SECONDS)
    this.sustainLevel = clamp(options.sustainLevel ?? DEFAULT_SUSTAIN_LEVEL, 0, 1)
    this.releaseSeconds = Math.max(0.001, options.releaseSeconds ?? DEFAULT_RELEASE_SECONDS)
    this.emergencyReleaseSeconds = Math.max(
      0.001,
      options.emergencyReleaseSeconds ?? DEFAULT_EMERGENCY_RELEASE_SECONDS
    )
  }

  noteOn(pitch: number, time = this.context.currentTime, velocity = DEFAULT_MIDI_VELOCITY): void {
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
    if (!voice) return
    if (Number.isFinite(voice.stopTime)) return

    this.releaseVoice(voice, Math.max(this.context.currentTime, time), this.releaseSeconds)
  }

  releaseAll(time = this.context.currentTime): void {
    const releaseStartTime = Math.max(this.context.currentTime, time)
    for (const voice of this.voices.values()) {
      if (!Number.isFinite(voice.stopTime)) {
        this.releaseVoice(voice, releaseStartTime, this.emergencyReleaseSeconds)
      }
    }
    for (const voice of this.auditionVoices) {
      if (voice.stopTime > releaseStartTime) {
        this.releaseVoice(voice, releaseStartTime, this.emergencyReleaseSeconds)
      }
    }
  }

  triggerNote(
    pitch: number,
    startTime: number,
    duration: number,
    velocity = DEFAULT_MIDI_VELOCITY
  ): void {
    this.noteOn(pitch, startTime, velocity)
    this.noteOff(pitch, startTime + Math.max(0, duration))
  }

  auditionNote(
    pitch: number,
    velocity = DEFAULT_MIDI_VELOCITY,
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

  connect(destination: AudioNode): void {
    this.output.connect(destination)
  }

  disconnect(): void {
    this.output.disconnect()
  }

  getActiveVoiceCount(): number {
    return this.voices.size + this.auditionVoices.size
  }

  dispose(): void {
    if (this.disposed) return

    for (const [pitch, voice] of this.voices) {
      const stopTime = Math.max(this.context.currentTime, voice.stopTime)
      try {
        voice.oscillator.stop(stopTime)
      } catch {
        // Oscillators may already be stopped by a scheduled noteOff.
      }
      voice.oscillator.disconnect()
      voice.gain.disconnect()
      this.voices.delete(pitch)
    }

    for (const voice of this.auditionVoices) {
      const stopTime = Math.max(this.context.currentTime, voice.stopTime)
      try {
        voice.oscillator.stop(stopTime)
      } catch {
        // Oscillators may already be stopped by a scheduled release.
      }
      voice.oscillator.disconnect()
      voice.gain.disconnect()
    }
    this.auditionVoices.clear()

    if (this.ownsOutput) {
      this.output.disconnect()
    }

    this.disposed = true
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('SimpleSynth has been disposed')
    }
  }

  private getVelocityAttackSeconds(normalizedVelocity: number): number {
    const velocityAttackScale = 1.6 - normalizedVelocity * 0.8
    return clamp(this.attackSeconds * velocityAttackScale, 0.003, this.attackSeconds * 2.5)
  }

  private createVoice(
    pitch: number,
    startTime: number,
    velocity: number,
    onEnded: () => void
  ): ActiveVoice {
    const velocityRatio = normalizeVelocityRatio(velocity)
    const gainPeak = normalizeVelocity(velocity)
    const sustainGain = gainPeak * this.sustainLevel
    const attackTime = this.getVelocityAttackSeconds(velocityRatio)
    const attackEndTime = startTime + attackTime
    const decayEndTime = attackEndTime + this.decaySeconds
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()

    oscillator.type = this.waveform
    oscillator.frequency.setValueAtTime(midiPitchToFrequency(pitch), startTime)
    gain.gain.cancelScheduledValues(startTime)
    gain.gain.setValueAtTime(0, startTime)
    gain.gain.linearRampToValueAtTime(gainPeak, attackEndTime)
    gain.gain.linearRampToValueAtTime(sustainGain, decayEndTime)

    oscillator.connect(gain)
    gain.connect(this.output)
    oscillator.start(startTime)

    const voice: ActiveVoice = {
      oscillator,
      gain,
      stopTime: Number.POSITIVE_INFINITY,
      sustainGain,
    }
    oscillator.onended = () => {
      onEnded()
      oscillator.disconnect()
      gain.disconnect()
    }

    return voice
  }

  private releaseVoice(voice: ActiveVoice, releaseStartTime: number, releaseSeconds: number): void {
    const stopTime = releaseStartTime + releaseSeconds

    voice.gain.gain.cancelScheduledValues(releaseStartTime)
    voice.gain.gain.setValueAtTime(voice.sustainGain, releaseStartTime)
    voice.gain.gain.linearRampToValueAtTime(0, stopTime)
    voice.oscillator.stop(stopTime)
    voice.stopTime = stopTime
  }
}
