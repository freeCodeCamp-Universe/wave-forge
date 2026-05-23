import { normalizeVelocity } from './SimpleSynth'

export interface SamplerInstrumentOptions {
  context: BaseAudioContext
  output?: AudioNode
  sampleBuffer?: AudioBuffer
  rootPitch?: number
  releaseSeconds?: number
}

interface ActiveSampleVoice {
  source: AudioBufferSourceNode
  gain: GainNode
  stopTime: number
}

const DEFAULT_ROOT_PITCH = 60
const DEFAULT_RELEASE_SECONDS = 0.03

export const getSamplerPlaybackRate = (pitch: number, rootPitch = DEFAULT_ROOT_PITCH): number =>
  2 ** ((pitch - rootPitch) / 12)

export class SamplerInstrument {
  private readonly context: BaseAudioContext
  private readonly output: AudioNode
  private readonly rootPitch: number
  private readonly releaseSeconds: number
  private sampleBuffer: AudioBuffer | null
  private readonly voices = new Map<number, ActiveSampleVoice[]>()
  private disposed = false

  constructor(options: SamplerInstrumentOptions) {
    this.context = options.context
    this.output = options.output ?? this.context.destination
    this.sampleBuffer = options.sampleBuffer ?? null
    this.rootPitch = options.rootPitch ?? DEFAULT_ROOT_PITCH
    this.releaseSeconds = Math.max(0.001, options.releaseSeconds ?? DEFAULT_RELEASE_SECONDS)
  }

  loadSample(sampleBuffer: AudioBuffer): void {
    this.assertNotDisposed()
    this.sampleBuffer = sampleBuffer
  }

  noteOn(pitch: number, time = this.context.currentTime, velocity = 100): void {
    this.assertNotDisposed()
    if (!this.sampleBuffer) return

    const startTime = Math.max(this.context.currentTime, time)
    const source = this.context.createBufferSource()
    const gain = this.context.createGain()

    source.buffer = this.sampleBuffer
    source.playbackRate.setValueAtTime(getSamplerPlaybackRate(pitch, this.rootPitch), startTime)
    gain.gain.setValueAtTime(normalizeVelocity(velocity), startTime)

    source.connect(gain)
    gain.connect(this.output)
    source.start(startTime)

    const voice: ActiveSampleVoice = {
      source,
      gain,
      stopTime: Number.POSITIVE_INFINITY,
    }

    source.onended = () => {
      this.removeVoice(pitch, voice)
      source.disconnect()
      gain.disconnect()
    }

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

  releaseAll(time = this.context.currentTime): void {
    const releaseStartTime = Math.max(this.context.currentTime, time)

    for (const voices of this.voices.values()) {
      for (const voice of voices) {
        if (!Number.isFinite(voice.stopTime)) {
          this.releaseVoice(voice, releaseStartTime)
        }
      }
    }
  }

  getActiveVoiceCount(): number {
    return Array.from(this.voices.values()).reduce((sum, voices) => sum + voices.length, 0)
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
    this.disposed = true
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
