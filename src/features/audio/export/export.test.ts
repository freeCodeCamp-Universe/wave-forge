import { describe, expect, it } from 'vitest'
import { encodeWAV } from './wav-encoder'

const createMockAudioBuffer = (duration = 1, channels = 2, sampleRate = 44100): AudioBuffer => {
  const sampleCount = duration * sampleRate
  const data: Float32Array[] = []
  for (let c = 0; c < channels; c++) {
    const channelData = new Float32Array(sampleCount)
    for (let i = 0; i < sampleCount; i++) {
      channelData[i] = Math.sin(i * 0.01) * 0.5
    }
    data.push(channelData)
  }
  return {
    length: sampleCount,
    numberOfChannels: channels,
    sampleRate,
    getChannelData: (c: number) => data[c],
    duration,
  } as unknown as AudioBuffer
}

describe('encodeWAV', () => {
  it('encodes stereo buffer to WAV', () => {
    const buffer = createMockAudioBuffer(1, 2, 44100)
    const blob = encodeWAV(buffer, { sampleRate: 44100, startTime: 0, duration: 1 })

    expect(blob.type).toBe('audio/wav')
    expect(blob.size).toBeGreaterThan(44)
  })

  it('encodes mono buffer', () => {
    const buffer = createMockAudioBuffer(1, 1, 48000)
    const blob = encodeWAV(buffer, { sampleRate: 48000, startTime: 0, duration: 1 })

    expect(blob.type).toBe('audio/wav')
  })
})
