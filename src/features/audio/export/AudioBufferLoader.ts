export class AudioBufferLoader {
  private cache: Map<string, AudioBuffer> = new Map()
  private context: AudioContext | null = null

  private getContext(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext()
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