type AudioContextConstructor = new () => AudioContext

const getBrowserGlobal = (): typeof globalThis & {
  webkitAudioContext?: AudioContextConstructor
} =>
  (typeof window !== 'undefined' ? window : globalThis) as typeof globalThis & {
    webkitAudioContext?: AudioContextConstructor
  }

export const AUDIO_DECODING_UNSUPPORTED_MESSAGE = 'Audio decoding is not supported in this browser.'

export const getAudioContextConstructor = (): AudioContextConstructor | null => {
  const browserGlobal = getBrowserGlobal()
  return (
    (globalThis.AudioContext as AudioContextConstructor | undefined) ??
    (browserGlobal.AudioContext as AudioContextConstructor | undefined) ??
    browserGlobal.webkitAudioContext ??
    null
  )
}

export class AudioBufferLoader {
  private cache: Map<string, AudioBuffer> = new Map()
  private context: AudioContext | null = null

  private getContext(): AudioContext {
    if (!this.context) {
      const AudioContextCtor = getAudioContextConstructor()
      if (!AudioContextCtor) {
        throw new Error(AUDIO_DECODING_UNSUPPORTED_MESSAGE)
      }

      this.context = new AudioContextCtor()
    }
    return this.context
  }

  async loadFromBlob(id: string, blob: Blob): Promise<AudioBuffer> {
    const existing = this.cache.get(id)
    if (existing) return existing

    const context = this.getContext()
    const arrayBuffer = await blob.arrayBuffer()
    const audioBuffer = await context.decodeAudioData(arrayBuffer)

    this.cache.set(id, audioBuffer)
    return audioBuffer
  }

  getBuffer(id: string): AudioBuffer | undefined {
    return this.cache.get(id)
  }

  hasBuffer(id: string): boolean {
    return this.cache.has(id)
  }

  clear(): void {
    this.cache.clear()
  }

  dispose(): void {
    this.clear()
    if (this.context) {
      this.context.close()
      this.context = null
    }
  }
}

export const audioBufferLoader = new AudioBufferLoader()
