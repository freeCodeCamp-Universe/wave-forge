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
    expect(gain.gain.setValueAtTime).toHaveBeenCalledWith(normalizeVelocity(64), 2)
    expect(source.connect).toHaveBeenCalledWith(gain)
    expect(gain.connect).toHaveBeenCalledWith(output)
    expect(source.start).toHaveBeenCalledWith(2)
    expect(gain.gain.cancelScheduledValues).toHaveBeenCalledWith(2.25)
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.3)
    expect(source.stop).toHaveBeenCalledWith(2.3)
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
