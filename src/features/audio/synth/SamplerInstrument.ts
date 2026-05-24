import { normalizeVelocity } from './SimpleSynth'

export interface SamplerInstrumentOptions {
  context: BaseAudioContext
  output?: AudioNode
  sampleBuffer?: AudioBuffer
  rootPitch?: number
  attackSeconds?: number
  decaySeconds?: number
  sustainLevel?: number
  releaseSeconds?: number
  trimStartSeconds?: number
  trimEndSeconds?: number
}

interface ActiveSampleVoice {
  source: AudioBufferSourceNode
  gain: GainNode
  stopTime: number
}

const DEFAULT_ROOT_PITCH = 60
const DEFAULT_ATTACK_SECONDS = 0.005
const DEFAULT_DECAY_SECONDS = 0.03
const DEFAULT_SUSTAIN_LEVEL = 1
const DEFAULT_RELEASE_SECONDS = 0.03
const DEFAULT_AUDITION_DURATION_SECONDS = 0.75
const MIN_AUDITION_DURATION_SECONDS = 0.05
const MAX_AUDITION_DURATION_SECONDS = 2

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

export const getSamplerPlaybackRate = (pitch: number, rootPitch = DEFAULT_ROOT_PITCH): number =>
  2 ** ((pitch - rootPitch) / 12)

export class SamplerInstrument {
  private readonly context: BaseAudioContext
  private readonly output: AudioNode
  private readonly rootPitch: number
  private readonly attackSeconds: number
  private readonly decaySeconds: number
  private readonly sustainLevel: number
  private readonly releaseSeconds: number
  private readonly trimStartSeconds: number
  private readonly trimEndSeconds?: number
  private sampleBuffer: AudioBuffer | null
  private readonly voices = new Map<number, ActiveSampleVoice[]>()
  private readonly auditionVoices = new Set<ActiveSampleVoice>()
  private disposed = false

  constructor(options: SamplerInstrumentOptions) {
    this.context = options.context
    this.output = options.output ?? this.context.destination
    this.sampleBuffer = options.sampleBuffer ?? null
    this.rootPitch = options.rootPitch ?? DEFAULT_ROOT_PITCH
    this.attackSeconds = Math.max(0.001, options.attackSeconds ?? DEFAULT_ATTACK_SECONDS)
    this.decaySeconds = Math.max(0, options.decaySeconds ?? DEFAULT_DECAY_SECONDS)
    this.sustainLevel = clamp(options.sustainLevel ?? DEFAULT_SUSTAIN_LEVEL, 0, 1)
    this.releaseSeconds = Math.max(0.001, options.releaseSeconds ?? DEFAULT_RELEASE_SECONDS)
    this.trimStartSeconds = Math.max(0, options.trimStartSeconds ?? 0)
    this.trimEndSeconds =
      options.trimEndSeconds !== undefined ? Math.max(0, options.trimEndSeconds) : undefined
  }

  loadSample(sampleBuffer: AudioBuffer): void {
    this.assertNotDisposed()
    this.sampleBuffer = sampleBuffer
  }

  noteOn(pitch: number, time = this.context.currentTime, velocity = 100): void {
    this.assertNotDisposed()
    if (!this.sampleBuffer) return

    const startTime = Math.max(this.context.currentTime, time)
    const voice = this.createVoice(pitch, startTime, velocity, () => {
      this.removeVoice(pitch, voice)
    })

    const voicesForPitch = this.voices.get(pitch) ?? []
    voicesForPitch.push(voice)
    this.voices.set(pitch, voicesForPitch)
  }

  noteOff(pitch: number, time = this.context.currentTime): void {
    const voices = this.voices.get(pitch)
    if (!voices) return

    for (const voice of voices) {
      if (Number.isFinite(voice.stopTime)) continue
      this.releaseVoice(voice, Math.max(this.context.currentTime, time))
    }
  }

  triggerNote(pitch: number, startTime: number, duration: number, velocity = 100): void {
    this.noteOn(pitch, startTime, velocity)
    this.noteOff(pitch, startTime + Math.max(0, duration))
  }

  auditionNote(
    pitch: number,
    velocity = 100,
    durationSeconds = DEFAULT_AUDITION_DURATION_SECONDS
  ): void {
    this.assertNotDisposed()
    if (!this.sampleBuffer) return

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
    this.releaseVoice(voice, startTime + duration)
  }

  releaseAll(time = this.context.currentTime): void {
    const releaseStartTime = Math.max(this.context.currentTime, time)

    for (const voices of this.voices.values()) {
      for (const voice of voices) {
        if (!Number.isFinite(voice.stopTime)) {
          this.releaseVoice(voice, releaseStartTime)
        }
      }
    }
    for (const voice of this.auditionVoices) {
      if (voice.stopTime > releaseStartTime) {
        this.releaseVoice(voice, releaseStartTime)
      }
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
        voice.source.disconnect()
        voice.gain.disconnect()
      }
    }
    this.voices.clear()
    for (const voice of this.auditionVoices) {
      voice.source.disconnect()
      voice.gain.disconnect()
    }
    this.auditionVoices.clear()
    this.disposed = true
  }

  private createVoice(
    pitch: number,
    startTime: number,
    velocity: number,
    onEnded: () => void
  ): ActiveSampleVoice {
    if (!this.sampleBuffer) {
      throw new Error('SamplerInstrument sample buffer is required to create a voice')
    }

    const source = this.context.createBufferSource()
    const gain = this.context.createGain()
    const trimStart = Math.min(
      this.trimStartSeconds,
      Math.max(0, this.sampleBuffer.duration - 0.001)
    )
    const trimEnd =
      this.trimEndSeconds !== undefined
        ? clamp(this.trimEndSeconds, trimStart + 0.001, this.sampleBuffer.duration)
        : this.sampleBuffer.duration
    const regionDuration = Math.max(0.001, trimEnd - trimStart)
    const peakGain = normalizeVelocity(velocity)
    const attackEndTime = startTime + this.attackSeconds
    const decayEndTime = attackEndTime + this.decaySeconds

    source.buffer = this.sampleBuffer
    source.playbackRate.setValueAtTime(getSamplerPlaybackRate(pitch, this.rootPitch), startTime)
    gain.gain.setValueAtTime(0, startTime)
    gain.gain.linearRampToValueAtTime(peakGain, attackEndTime)
    gain.gain.linearRampToValueAtTime(peakGain * this.sustainLevel, decayEndTime)

    source.connect(gain)
    gain.connect(this.output)
    source.start(startTime, trimStart, regionDuration)

    const voice: ActiveSampleVoice = {
      source,
      gain,
      stopTime: Number.POSITIVE_INFINITY,
    }

    source.onended = () => {
      onEnded()
      source.disconnect()
      gain.disconnect()
    }

    return voice
  }

  private releaseVoice(voice: ActiveSampleVoice, releaseStartTime: number): void {
    const stopTime = releaseStartTime + this.releaseSeconds
    voice.gain.gain.cancelScheduledValues(releaseStartTime)
    voice.gain.gain.setValueAtTime(voice.gain.gain.value, releaseStartTime)
    voice.gain.gain.linearRampToValueAtTime(0, stopTime)
    voice.source.stop(stopTime)
    voice.stopTime = stopTime
  }

  private removeVoice(pitch: number, voice: ActiveSampleVoice): void {
    const voices = this.voices.get(pitch)
    if (!voices) return

    const nextVoices = voices.filter((item) => item !== voice)
    if (nextVoices.length === 0) {
      this.voices.delete(pitch)
      return
    }

    this.voices.set(pitch, nextVoices)
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('SamplerInstrument has been disposed')
    }
  }
}
