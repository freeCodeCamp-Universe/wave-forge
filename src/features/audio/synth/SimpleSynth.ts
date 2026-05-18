export type SimpleSynthWaveform = OscillatorType

export interface SimpleSynthOptions {
  context?: AudioContext
  output?: AudioNode
  waveform?: SimpleSynthWaveform
  attackSeconds?: number
  releaseSeconds?: number
}

interface ActiveVoice {
  oscillator: OscillatorNode
  gain: GainNode
  stopTime: number
}

const DEFAULT_ATTACK_SECONDS = 0.01
const DEFAULT_RELEASE_SECONDS = 0.08
const DEFAULT_WAVEFORM: SimpleSynthWaveform = 'triangle'
const DEFAULT_MIDI_VELOCITY = 100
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
  private readonly context: AudioContext
  private readonly output: AudioNode
  private readonly ownsOutput: boolean
  private readonly waveform: SimpleSynthWaveform
  private readonly attackSeconds: number
  private readonly releaseSeconds: number
  private readonly voices = new Map<number, ActiveVoice>()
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
    this.releaseSeconds = Math.max(0.001, options.releaseSeconds ?? DEFAULT_RELEASE_SECONDS)
  }

  noteOn(pitch: number, time = this.context.currentTime, velocity = DEFAULT_MIDI_VELOCITY): void {
    this.assertNotDisposed()
    this.noteOff(pitch, time)

    const startTime = Math.max(this.context.currentTime, time)
    const velocityRatio = normalizeVelocityRatio(velocity)
    const gainPeak = normalizeVelocity(velocity)
    const attackTime = this.getVelocityAttackSeconds(velocityRatio)
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()

    oscillator.type = this.waveform
    oscillator.frequency.setValueAtTime(midiPitchToFrequency(pitch), startTime)
    gain.gain.cancelScheduledValues(startTime)
    gain.gain.setValueAtTime(0, startTime)
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + attackTime)

    oscillator.connect(gain)
    gain.connect(this.output)
    oscillator.start(startTime)

    const voice: ActiveVoice = {
      oscillator,
      gain,
      stopTime: Number.POSITIVE_INFINITY,
    }
    oscillator.onended = () => {
      if (this.voices.get(pitch) === voice) {
        this.voices.delete(pitch)
      }
      oscillator.disconnect()
      gain.disconnect()
    }

    this.voices.set(pitch, voice)
  }

  noteOff(pitch: number, time = this.context.currentTime): void {
    const voice = this.voices.get(pitch)
    if (!voice) return
    if (Number.isFinite(voice.stopTime)) return

    const releaseStartTime = Math.max(this.context.currentTime, time)
    const stopTime = releaseStartTime + this.releaseSeconds

    voice.gain.gain.cancelScheduledValues(releaseStartTime)
    voice.gain.gain.setValueAtTime(voice.gain.gain.value, releaseStartTime)
    voice.gain.gain.linearRampToValueAtTime(0, stopTime)
    voice.oscillator.stop(stopTime)
    voice.stopTime = stopTime
  }

  releaseAll(time = this.context.currentTime): void {
    for (const pitch of this.voices.keys()) {
      this.noteOff(pitch, time)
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

  connect(destination: AudioNode): void {
    this.output.connect(destination)
  }

  disconnect(): void {
    this.output.disconnect()
  }

  getActiveVoiceCount(): number {
    return this.voices.size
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
}
