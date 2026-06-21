import { normalizeVelocity, normalizeVelocityRatio } from './SimpleSynth'

export type DrumKitSound =
  | 'kick'
  | 'snare'
  | 'closedHat'
  | 'openHat'
  | 'clap'
  | 'lowTom'
  | 'midTom'
  | 'highTom'
  | 'crash'

export interface DrumKitInstrumentOptions {
  context: BaseAudioContext
  output?: AudioNode
}

interface ActiveDrumVoice {
  stopTime: number
  cleanup: () => void
  release?: (time: number) => void
}

export const DRUM_KIT_NOTE_MAP: Record<DrumKitSound, number> = {
  kick: 36,
  snare: 38,
  closedHat: 42,
  openHat: 46,
  clap: 39,
  lowTom: 45,
  midTom: 47,
  highTom: 50,
  crash: 49,
}

export const DRUM_KIT_ROWS: Array<{ pitch: number; name: string; sound?: DrumKitSound }> = [
  { pitch: 50, name: 'High Tom', sound: 'highTom' },
  { pitch: 49, name: 'Crash', sound: 'crash' },
  { pitch: 47, name: 'Mid Tom', sound: 'midTom' },
  { pitch: 46, name: 'Open Hat', sound: 'openHat' },
  { pitch: 45, name: 'Low Tom', sound: 'lowTom' },
  { pitch: 42, name: 'Closed Hat', sound: 'closedHat' },
  { pitch: 39, name: 'Clap', sound: 'clap' },
  { pitch: 38, name: 'Snare', sound: 'snare' },
  { pitch: 36, name: 'Kick', sound: 'kick' },
]

const SOUND_BY_PITCH = new Map<number, DrumKitSound>(
  DRUM_KIT_ROWS.flatMap((row) => (row.sound ? [[row.pitch, row.sound] as const] : []))
)
const NAME_BY_PITCH = new Map<number, string>(DRUM_KIT_ROWS.map((row) => [row.pitch, row.name]))
const DEFAULT_VELOCITY = 100
const DEFAULT_AUDITION_DURATION_SECONDS = 0.6
const MIN_AUDITION_DURATION_SECONDS = 0.03
const MAX_AUDITION_DURATION_SECONDS = 2

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

export const getDrumKitSoundForPitch = (pitch: number): DrumKitSound | null =>
  SOUND_BY_PITCH.get(pitch) ?? null

export const getDrumKitNameForPitch = (pitch: number): string =>
  NAME_BY_PITCH.get(pitch) ?? `MIDI ${pitch}`

export class DrumKitInstrument {
  private readonly context: BaseAudioContext
  private readonly output: AudioNode
  private readonly voices = new Map<number, ActiveDrumVoice[]>()
  private readonly auditionVoices = new Set<ActiveDrumVoice>()
  private disposed = false

  constructor(options: DrumKitInstrumentOptions) {
    this.context = options.context
    this.output = options.output ?? this.context.destination
  }

  noteOn(pitch: number, time = this.context.currentTime, velocity = DEFAULT_VELOCITY): void {
    this.assertNotDisposed()
    const voice = this.createVoice(pitch, Math.max(this.context.currentTime, time), velocity)
    const voices = this.voices.get(pitch) ?? []
    voices.push(voice)
    this.voices.set(pitch, voices)
  }

  noteOff(pitch: number, time = this.context.currentTime): void {
    const voices = this.voices.get(pitch)
    if (!voices) return

    for (const voice of voices) {
      if (voice.release && voice.stopTime > time) {
        voice.release(Math.max(this.context.currentTime, time))
      }
    }
  }

  triggerNote(
    pitch: number,
    startTime: number,
    duration: number,
    velocity = DEFAULT_VELOCITY
  ): void {
    this.noteOn(pitch, startTime, velocity)
    if (duration > 0) {
      this.noteOff(pitch, startTime + duration)
    }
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
    voice.release?.(startTime + duration)
  }

  releaseAll(time = this.context.currentTime): void {
    const releaseTime = Math.max(this.context.currentTime, time)
    for (const voices of this.voices.values()) {
      for (const voice of voices) {
        voice.release?.(releaseTime)
      }
    }
    for (const voice of this.auditionVoices) {
      voice.release?.(releaseTime)
    }
  }

  getActiveVoiceCount(): number {
    return (
      Array.from(this.voices.values()).reduce((sum, voices) => sum + voices.length, 0) +
      this.auditionVoices.size
    )
  }

  dispose(): void {
    if (this.disposed) return

    this.releaseAll()
    for (const voices of this.voices.values()) {
      for (const voice of voices) {
        voice.cleanup()
      }
    }
    this.voices.clear()
    for (const voice of this.auditionVoices) {
      voice.cleanup()
    }
    this.auditionVoices.clear()
    this.disposed = true
  }

  private createVoice(
    pitch: number,
    startTime: number,
    velocity: number,
    onEnded?: () => void
  ): ActiveDrumVoice {
    const sound = getDrumKitSoundForPitch(pitch)

    switch (sound) {
      case 'kick':
        return this.createKick(startTime, velocity, pitch, onEnded)
      case 'snare':
        return this.createSnare(startTime, velocity, onEnded)
      case 'closedHat':
        return this.createHat(startTime, velocity, 0.08, onEnded)
      case 'openHat':
        return this.createHat(startTime, velocity, 0.35, onEnded)
      case 'clap':
        return this.createClap(startTime, velocity, onEnded)
      case 'lowTom':
        return this.createTom(startTime, velocity, 110, onEnded)
      case 'midTom':
        return this.createTom(startTime, velocity, 150, onEnded)
      case 'highTom':
        return this.createTom(startTime, velocity, 205, onEnded)
      case 'crash':
        return this.createCrash(startTime, velocity, onEnded)
      default:
        return this.createTom(startTime, velocity, 130 * 2 ** ((pitch - 45) / 12), onEnded)
    }
  }

  private createKick(
    startTime: number,
    velocity: number,
    pitch: number,
    onEnded?: () => void
  ): ActiveDrumVoice {
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    const peak = normalizeVelocity(velocity) * 1.25
    const stopTime = startTime + 0.48
    const baseFrequency = pitch === DRUM_KIT_NOTE_MAP.kick ? 48 : 42

    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(baseFrequency * 3.2, startTime)
    oscillator.frequency.exponentialRampToValueAtTime?.(baseFrequency, startTime + 0.08)
    oscillator.frequency.linearRampToValueAtTime(baseFrequency * 0.7, stopTime)
    gain.gain.setValueAtTime(0.0001, startTime)
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.008)
    gain.gain.exponentialRampToValueAtTime?.(0.0001, stopTime)
    gain.gain.linearRampToValueAtTime(0, stopTime + 0.01)

    oscillator.connect(gain)
    gain.connect(this.output)
    oscillator.start(startTime)
    oscillator.stop(stopTime + 0.02)

    return this.createManagedVoice({
      stopTime: stopTime + 0.02,
      nodes: [oscillator, gain],
      stopNodes: () => oscillator.stop(stopTime + 0.02),
      onEnded,
      endSource: oscillator,
      release: (time) => {
        gain.gain.cancelScheduledValues(time)
        gain.gain.setValueAtTime(gain.gain.value || 0.0001, time)
        gain.gain.linearRampToValueAtTime(0, time + 0.03)
      },
    })
  }

  private createSnare(startTime: number, velocity: number, onEnded?: () => void): ActiveDrumVoice {
    const noise = this.createNoiseSource(0.2)
    const noiseFilter = this.context.createBiquadFilter()
    const noiseGain = this.context.createGain()
    const tone = this.context.createOscillator()
    const toneGain = this.context.createGain()
    const peak = normalizeVelocity(velocity)
    const stopTime = startTime + 0.22

    noiseFilter.type = 'bandpass'
    noiseFilter.frequency.setValueAtTime(1800, startTime)
    noiseFilter.Q.value = 0.8
    noiseGain.gain.setValueAtTime(0.0001, startTime)
    noiseGain.gain.linearRampToValueAtTime(peak, startTime + 0.006)
    noiseGain.gain.exponentialRampToValueAtTime?.(0.0001, stopTime)
    noiseGain.gain.linearRampToValueAtTime(0, stopTime + 0.01)

    tone.type = 'triangle'
    tone.frequency.setValueAtTime(190, startTime)
    toneGain.gain.setValueAtTime(0.0001, startTime)
    toneGain.gain.linearRampToValueAtTime(peak * 0.35, startTime + 0.006)
    toneGain.gain.exponentialRampToValueAtTime?.(0.0001, startTime + 0.12)

    noise.connect(noiseFilter)
    noiseFilter.connect(noiseGain)
    noiseGain.connect(this.output)
    tone.connect(toneGain)
    toneGain.connect(this.output)
    noise.start(startTime)
    noise.stop(stopTime + 0.02)
    tone.start(startTime)
    tone.stop(stopTime + 0.02)

    return this.createManagedVoice({
      stopTime: stopTime + 0.02,
      nodes: [noise, noiseFilter, noiseGain, tone, toneGain],
      stopNodes: () => {
        noise.stop(stopTime + 0.02)
        tone.stop(stopTime + 0.02)
      },
      onEnded,
      endSource: noise,
      release: (time) => {
        noiseGain.gain.cancelScheduledValues(time)
        noiseGain.gain.linearRampToValueAtTime(0, time + 0.025)
        toneGain.gain.cancelScheduledValues(time)
        toneGain.gain.linearRampToValueAtTime(0, time + 0.025)
      },
    })
  }

  private createHat(
    startTime: number,
    velocity: number,
    decaySeconds: number,
    onEnded?: () => void
  ): ActiveDrumVoice {
    const noise = this.createNoiseSource(decaySeconds)
    const filter = this.context.createBiquadFilter()
    const gain = this.context.createGain()
    const peak = normalizeVelocity(velocity) * 0.7
    const stopTime = startTime + decaySeconds

    filter.type = 'highpass'
    filter.frequency.setValueAtTime(6500, startTime)
    filter.Q.value = 0.6
    gain.gain.setValueAtTime(0.0001, startTime)
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.003)
    gain.gain.exponentialRampToValueAtTime?.(0.0001, stopTime)
    gain.gain.linearRampToValueAtTime(0, stopTime + 0.01)
    noise.connect(filter)
    filter.connect(gain)
    gain.connect(this.output)
    noise.start(startTime)
    noise.stop(stopTime + 0.02)

    return this.createManagedVoice({
      stopTime: stopTime + 0.02,
      nodes: [noise, filter, gain],
      stopNodes: () => noise.stop(stopTime + 0.02),
      onEnded,
      endSource: noise,
      release: (time) => {
        gain.gain.cancelScheduledValues(time)
        gain.gain.linearRampToValueAtTime(0, time + 0.02)
      },
    })
  }

  private createClap(startTime: number, velocity: number, onEnded?: () => void): ActiveDrumVoice {
    const noise = this.createNoiseSource(0.28)
    const filter = this.context.createBiquadFilter()
    const gain = this.context.createGain()
    const peak = normalizeVelocity(velocity) * 0.85
    const burstOffsets = [0, 0.018, 0.036]
    const stopTime = startTime + 0.28

    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(1400, startTime)
    filter.Q.value = 0.7
    gain.gain.setValueAtTime(0.0001, startTime)
    burstOffsets.forEach((offset) => {
      gain.gain.linearRampToValueAtTime(peak, startTime + offset + 0.004)
      gain.gain.linearRampToValueAtTime(0.0001, startTime + offset + 0.014)
    })
    gain.gain.linearRampToValueAtTime(peak * 0.45, startTime + 0.07)
    gain.gain.exponentialRampToValueAtTime?.(0.0001, stopTime)
    gain.gain.linearRampToValueAtTime(0, stopTime + 0.01)
    noise.connect(filter)
    filter.connect(gain)
    gain.connect(this.output)
    noise.start(startTime)
    noise.stop(stopTime + 0.02)

    return this.createManagedVoice({
      stopTime: stopTime + 0.02,
      nodes: [noise, filter, gain],
      stopNodes: () => noise.stop(stopTime + 0.02),
      onEnded,
      endSource: noise,
      release: (time) => {
        gain.gain.cancelScheduledValues(time)
        gain.gain.linearRampToValueAtTime(0, time + 0.025)
      },
    })
  }

  private createTom(
    startTime: number,
    velocity: number,
    frequency: number,
    onEnded?: () => void
  ): ActiveDrumVoice {
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    const peak = normalizeVelocity(velocity)
    const stopTime = startTime + 0.42

    oscillator.type = 'triangle'
    oscillator.frequency.setValueAtTime(frequency * 1.35, startTime)
    oscillator.frequency.exponentialRampToValueAtTime?.(frequency, startTime + 0.12)
    gain.gain.setValueAtTime(0.0001, startTime)
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.006)
    gain.gain.exponentialRampToValueAtTime?.(0.0001, stopTime)
    gain.gain.linearRampToValueAtTime(0, stopTime + 0.01)
    oscillator.connect(gain)
    gain.connect(this.output)
    oscillator.start(startTime)
    oscillator.stop(stopTime + 0.02)

    return this.createManagedVoice({
      stopTime: stopTime + 0.02,
      nodes: [oscillator, gain],
      stopNodes: () => oscillator.stop(stopTime + 0.02),
      onEnded,
      endSource: oscillator,
      release: (time) => {
        gain.gain.cancelScheduledValues(time)
        gain.gain.linearRampToValueAtTime(0, time + 0.03)
      },
    })
  }

  private createCrash(startTime: number, velocity: number, onEnded?: () => void): ActiveDrumVoice {
    const noise = this.createNoiseSource(1.4)
    const highpass = this.context.createBiquadFilter()
    const lowpass = this.context.createBiquadFilter()
    const gain = this.context.createGain()
    const peak = normalizeVelocity(velocity) * 0.9
    const stopTime = startTime + 1.4

    highpass.type = 'highpass'
    highpass.frequency.setValueAtTime(4200, startTime)
    lowpass.type = 'lowpass'
    lowpass.frequency.setValueAtTime(13000, startTime)
    gain.gain.setValueAtTime(0.0001, startTime)
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.006)
    gain.gain.exponentialRampToValueAtTime?.(0.0001, stopTime)
    gain.gain.linearRampToValueAtTime(0, stopTime + 0.02)
    noise.connect(highpass)
    highpass.connect(lowpass)
    lowpass.connect(gain)
    gain.connect(this.output)
    noise.start(startTime)
    noise.stop(stopTime + 0.04)

    return this.createManagedVoice({
      stopTime: stopTime + 0.04,
      nodes: [noise, highpass, lowpass, gain],
      stopNodes: () => noise.stop(stopTime + 0.04),
      onEnded,
      endSource: noise,
      release: (time) => {
        gain.gain.cancelScheduledValues(time)
        gain.gain.linearRampToValueAtTime(0, time + 0.05)
      },
    })
  }

  private createNoiseSource(durationSeconds: number): AudioBufferSourceNode {
    const sampleRate = this.context.sampleRate
    const frameCount = Math.max(1, Math.ceil(sampleRate * durationSeconds))
    const buffer = this.context.createBuffer(1, frameCount, sampleRate)
    const channel = buffer.getChannelData(0)

    for (let index = 0; index < frameCount; index += 1) {
      channel[index] = (Math.random() * 2 - 1) * (1 - index / frameCount) ** 0.35
    }

    const source = this.context.createBufferSource()
    source.buffer = buffer
    return source
  }

  private createManagedVoice({
    stopTime,
    nodes,
    stopNodes,
    endSource,
    onEnded,
    release,
  }: {
    stopTime: number
    nodes: AudioNode[]
    stopNodes: () => void
    endSource: AudioScheduledSourceNode
    onEnded?: () => void
    release?: (time: number) => void
  }): ActiveDrumVoice {
    let cleanedUp = false
    let didStop = false
    const cleanup = () => {
      if (cleanedUp) return
      cleanedUp = true
      nodes.forEach((node) => node.disconnect())
    }

    const voice: ActiveDrumVoice = {
      stopTime,
      cleanup,
      release,
    }

    endSource.onended = () => {
      onEnded?.()
      cleanup()
    }

    voice.release = release
      ? (time: number) => {
          release(time)
          voice.stopTime = Math.min(voice.stopTime, time + 0.06)
          if (!didStop) {
            didStop = true
            try {
              stopNodes()
            } catch {
              // Some Web Audio nodes may already have a scheduled stop.
            }
          }
        }
      : undefined

    return voice
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('DrumKitInstrument has been disposed')
    }
  }
}

export const getDrumKitVelocityRatio = normalizeVelocityRatio
