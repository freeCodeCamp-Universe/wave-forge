import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AudioBufferLoader } from './AudioBufferLoader'

const createMockAudioBuffer = (): AudioBuffer => {
  return {
    length: 1024,
    duration: 1024 / 44100,
    sampleRate: 44100,
    numberOfChannels: 2,
    getChannelData: () => new Float32Array(1024),
  } as unknown as AudioBuffer
}

const createBlobLike = (payload: string): Blob => {
  const bytes = new TextEncoder().encode(payload)
  return {
    arrayBuffer: vi.fn(async () => bytes.buffer.slice(0)),
  } as unknown as Blob
}

describe('AudioBufferLoader', () => {
  let loader: AudioBufferLoader
  let originalAudioContext: typeof globalThis.AudioContext | undefined

  const closeSpy = vi.fn(async () => undefined)
  const decodeAudioDataSpy = vi.fn(async () => createMockAudioBuffer())
  const audioContextCtor = vi.fn(() => ({
    decodeAudioData: decodeAudioDataSpy,
    close: closeSpy,
  }))

  beforeEach(() => {
    loader = new AudioBufferLoader()
    originalAudioContext = globalThis.AudioContext

    closeSpy.mockClear()
    decodeAudioDataSpy.mockClear()
    audioContextCtor.mockClear()

    Object.defineProperty(globalThis, 'AudioContext', {
      writable: true,
      configurable: true,
      value: audioContextCtor,
    })
  })

  afterEach(() => {
    loader.dispose()

    Object.defineProperty(globalThis, 'AudioContext', {
      writable: true,
      configurable: true,
      value: originalAudioContext,
    })
  })

  it('loads and caches decoded buffers by id', async () => {
    const blob = createBlobLike('fake-audio-data')

    const first = await loader.loadFromBlob('clip-1', blob)
    const second = await loader.loadFromBlob('clip-1', blob)

    expect(first).toBe(second)
    expect(loader.getBuffer('clip-1')).toBe(first)
    expect(loader.hasBuffer('clip-1')).toBe(true)
    expect(audioContextCtor).toHaveBeenCalledTimes(1)
    expect(decodeAudioDataSpy).toHaveBeenCalledTimes(1)
  })

  it('uses one AudioContext for multiple ids', async () => {
    const blobA = createBlobLike('a')
    const blobB = createBlobLike('b')

    await loader.loadFromBlob('clip-a', blobA)
    await loader.loadFromBlob('clip-b', blobB)

    expect(audioContextCtor).toHaveBeenCalledTimes(1)
    expect(decodeAudioDataSpy).toHaveBeenCalledTimes(2)
  })

  it('clears in-memory cache without disposing the context', async () => {
    await loader.loadFromBlob('clip-clear', createBlobLike('x'))

    loader.clear()

    expect(loader.hasBuffer('clip-clear')).toBe(false)
    expect(closeSpy).not.toHaveBeenCalled()
  })

  it('disposes cache and closes context', async () => {
    await loader.loadFromBlob('clip-dispose', createBlobLike('x'))

    loader.dispose()

    expect(loader.hasBuffer('clip-dispose')).toBe(false)
    expect(closeSpy).toHaveBeenCalledTimes(1)
  })

  it('creates a new AudioContext after dispose', async () => {
    await loader.loadFromBlob('first', createBlobLike('x'))
    loader.dispose()

    await loader.loadFromBlob('second', createBlobLike('y'))

    expect(audioContextCtor).toHaveBeenCalledTimes(2)
  })
})
