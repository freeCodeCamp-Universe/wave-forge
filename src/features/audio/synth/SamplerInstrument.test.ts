import { describe, expect, it, vi } from 'vitest'
import { getSamplerPlaybackRate, SamplerInstrument } from './SamplerInstrument'
import { normalizeVelocity } from './SimpleSynth'

class FakeAudioParam {
  value = 0
  cancelScheduledValues = vi.fn()
  setValueAtTime = vi.fn((value: number) => {
    this.value = value
  })
  linearRampToValueAtTime = vi.fn((value: number) => {
    this.value = value
  })
}

class FakeAudioNode {
  connect = vi.fn()
  disconnect = vi.fn()
}

class FakeGainNode extends FakeAudioNode {
  gain = new FakeAudioParam()
}

class FakeAudioBufferSourceNode extends FakeAudioNode {
  buffer: AudioBuffer | null = null
  playbackRate = new FakeAudioParam()
  start = vi.fn()
  stop = vi.fn()
  onended: (() => void) | null = null
}

class FakeAudioContext {
  currentTime = 0
  destination = new FakeAudioNode()
  sources: FakeAudioBufferSourceNode[] = []
  gains: FakeGainNode[] = []

  createBufferSource(): AudioBufferSourceNode {
    const source = new FakeAudioBufferSourceNode()
    this.sources.push(source)
    return source as unknown as AudioBufferSourceNode
  }

  createGain(): GainNode {
    const gain = new FakeGainNode()
    this.gains.push(gain)
    return gain as unknown as GainNode
  }
}

describe('SamplerInstrument', () => {
  it('maps MIDI pitch distance to sample playback rate', () => {
    expect(getSamplerPlaybackRate(60, 60)).toBe(1)
    expect(getSamplerPlaybackRate(72, 60)).toBe(2)
    expect(getSamplerPlaybackRate(48, 60)).toBe(0.5)
  })

  it('triggers an audio buffer source with pitch shift and velocity gain', () => {
    const context = new FakeAudioContext()
    const output = new FakeAudioNode()
    const sampleBuffer = { duration: 1 } as AudioBuffer
    const sampler = new SamplerInstrument({
      context: context as unknown as AudioContext,
      output: output as unknown as AudioNode,
      sampleBuffer,
      rootPitch: 60,
      releaseSeconds: 0.05,
    })

    sampler.triggerNote(72, 2, 0.25, 64)

    const source = context.sources[0]
    const gain = context.gains[0]

    expect(source.buffer).toBe(sampleBuffer)
    expect(source.playbackRate.setValueAtTime).toHaveBeenCalledWith(2, 2)
    expect(gain.gain.setValueAtTime).toHaveBeenCalledWith(0, 2)
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(normalizeVelocity(64), 2.005)
    expect(source.connect).toHaveBeenCalledWith(gain)
    expect(gain.connect).toHaveBeenCalledWith(output)
    expect(source.start).toHaveBeenCalledWith(2, 0, 1)
    expect(gain.gain.cancelScheduledValues).toHaveBeenCalledWith(2.25)
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.3)
    expect(source.stop).toHaveBeenCalledWith(2.3)
  })

  it('auditions a one-shot sample with automatic release timing', () => {
    const context = new FakeAudioContext()
    const output = new FakeAudioNode()
    const sampleBuffer = { duration: 1 } as AudioBuffer
    const sampler = new SamplerInstrument({
      context: context as unknown as AudioContext,
      output: output as unknown as AudioNode,
      sampleBuffer,
      rootPitch: 60,
      releaseSeconds: 0.05,
    })

    context.currentTime = 3
    sampler.auditionNote(72, 64)

    const source = context.sources[0]
    const gain = context.gains[0]

    expect(source.playbackRate.setValueAtTime).toHaveBeenCalledWith(2, 3)
    expect(source.start).toHaveBeenCalledWith(3, 0, 1)
    expect(gain.gain.cancelScheduledValues).toHaveBeenCalledWith(3.75)
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 3.8)
    expect(source.stop).toHaveBeenCalledWith(3.8)
  })

  it('clamps audition sample duration and cleans up the preview voice when it ends', () => {
    const context = new FakeAudioContext()
    const sampler = new SamplerInstrument({
      context: context as unknown as AudioContext,
      sampleBuffer: { duration: 3 } as AudioBuffer,
      releaseSeconds: 0.1,
    })

    sampler.auditionNote(60, 100, 9)
    expect(context.sources[0].stop).toHaveBeenCalledWith(2.1)
    expect(sampler.getActiveVoiceCount()).toBe(1)

    context.sources[0].onended?.()

    expect(sampler.getActiveVoiceCount()).toBe(0)
    expect(context.sources[0].disconnect).toHaveBeenCalled()
    expect(context.gains[0].disconnect).toHaveBeenCalled()

    sampler.auditionNote(60, 100, 0)
    expect(context.sources[1].stop.mock.calls[0][0]).toBeCloseTo(0.15)
  })

  it('applies ADSR settings to sample playback', () => {
    const context = new FakeAudioContext()
    const sampler = new SamplerInstrument({
      context: context as unknown as AudioContext,
      sampleBuffer: { duration: 1 } as AudioBuffer,
      attackSeconds: 0.1,
      decaySeconds: 0.2,
      sustainLevel: 0.4,
      releaseSeconds: 0.3,
    })

    sampler.triggerNote(60, 1, 0.5, 100)

    const gain = context.gains[0].gain
    const peakGain = normalizeVelocity(100)

    expect(gain.setValueAtTime).toHaveBeenCalledWith(0, 1)
    expect(gain.linearRampToValueAtTime).toHaveBeenCalledWith(peakGain, 1.1)
    expect(gain.linearRampToValueAtTime).toHaveBeenCalledWith(peakGain * 0.4, 1.3)
    expect(gain.cancelScheduledValues).toHaveBeenCalledWith(1.5)
    expect(context.sources[0].stop).toHaveBeenCalledWith(1.8)
  })

  it('uses trim offsets for the playback region', () => {
    const context = new FakeAudioContext()
    const sampler = new SamplerInstrument({
      context: context as unknown as AudioContext,
      sampleBuffer: { duration: 4 } as AudioBuffer,
      trimStartSeconds: 0.5,
      trimEndSeconds: 2.25,
    })

    sampler.noteOn(60, 3, 100)

    expect(context.sources[0].start).toHaveBeenCalledWith(3, 0.5, 1.75)
  })

  it('does not create voices until a sample is loaded', () => {
    const context = new FakeAudioContext()
    const sampler = new SamplerInstrument({ context: context as unknown as AudioContext })

    sampler.noteOn(60, 1, 100)
    expect(context.sources).toHaveLength(0)

    sampler.loadSample({ duration: 1 } as AudioBuffer)
    sampler.noteOn(60, 1, 100)
    expect(context.sources).toHaveLength(1)
  })
})
