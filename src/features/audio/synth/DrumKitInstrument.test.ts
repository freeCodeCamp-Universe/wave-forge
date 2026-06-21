import { describe, expect, it, vi } from 'vitest'
import {
  DRUM_KIT_NOTE_MAP,
  DrumKitInstrument,
  getDrumKitNameForPitch,
  getDrumKitSoundForPitch,
} from './DrumKitInstrument'

class FakeAudioParam {
  value = 0
  cancelScheduledValues = vi.fn()
  setValueAtTime = vi.fn((value: number) => {
    this.value = value
  })
  linearRampToValueAtTime = vi.fn((value: number) => {
    this.value = value
  })
  exponentialRampToValueAtTime = vi.fn((value: number) => {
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

class FakeOscillatorNode extends FakeAudioNode {
  type: OscillatorType = 'sine'
  frequency = new FakeAudioParam()
  start = vi.fn()
  stop = vi.fn()
  onended: (() => void) | null = null
}

class FakeBufferSourceNode extends FakeAudioNode {
  buffer: AudioBuffer | null = null
  playbackRate = new FakeAudioParam()
  start = vi.fn()
  stop = vi.fn()
  onended: (() => void) | null = null
}

class FakeBiquadFilterNode extends FakeAudioNode {
  type: BiquadFilterType = 'lowpass'
  frequency = new FakeAudioParam()
  Q = new FakeAudioParam()
}

class FakeAudioBuffer {
  channels: Float32Array[]

  constructor(
    public numberOfChannels: number,
    public length: number,
    public sampleRate: number
  ) {
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length))
  }

  get duration(): number {
    return this.length / this.sampleRate
  }

  getChannelData(channel: number): Float32Array {
    return this.channels[channel]
  }
}

class FakeAudioContext {
  currentTime = 0
  sampleRate = 44100
  destination = new FakeAudioNode()
  gains: FakeGainNode[] = []
  oscillators: FakeOscillatorNode[] = []
  bufferSources: FakeBufferSourceNode[] = []
  filters: FakeBiquadFilterNode[] = []
  buffers: FakeAudioBuffer[] = []

  createGain(): GainNode {
    const gain = new FakeGainNode()
    this.gains.push(gain)
    return gain as unknown as GainNode
  }

  createOscillator(): OscillatorNode {
    const oscillator = new FakeOscillatorNode()
    this.oscillators.push(oscillator)
    return oscillator as unknown as OscillatorNode
  }

  createBufferSource(): AudioBufferSourceNode {
    const source = new FakeBufferSourceNode()
    this.bufferSources.push(source)
    return source as unknown as AudioBufferSourceNode
  }

  createBiquadFilter(): BiquadFilterNode {
    const filter = new FakeBiquadFilterNode()
    this.filters.push(filter)
    return filter as unknown as BiquadFilterNode
  }

  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
    const buffer = new FakeAudioBuffer(channels, length, sampleRate)
    this.buffers.push(buffer)
    return buffer as unknown as AudioBuffer
  }
}

describe('DrumKitInstrument', () => {
  it('maps supported drum names to MIDI notes', () => {
    expect(DRUM_KIT_NOTE_MAP).toMatchObject({
      kick: 36,
      snare: 38,
      closedHat: 42,
      openHat: 46,
      clap: 39,
      lowTom: 45,
      midTom: 47,
      highTom: 50,
      crash: 49,
    })
    expect(getDrumKitSoundForPitch(36)).toBe('kick')
    expect(getDrumKitSoundForPitch(38)).toBe('snare')
    expect(getDrumKitNameForPitch(42)).toBe('Closed Hat')
  })

  it('synthesizes kick with a pitched oscillator envelope', () => {
    const context = new FakeAudioContext()
    const drumKit = new DrumKitInstrument({ context: context as unknown as AudioContext })

    drumKit.triggerNote(36, 1, 0.25, 100)

    expect(context.oscillators).toHaveLength(1)
    expect(context.oscillators[0].type).toBe('sine')
    expect(context.oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(
      expect.any(Number),
      1
    )
    expect(context.oscillators[0].start).toHaveBeenCalledWith(1)
    expect(context.oscillators[0].stop).toHaveBeenCalledWith(expect.any(Number))
  })

  it('synthesizes snare and hats with filtered noise bursts', () => {
    const context = new FakeAudioContext()
    const drumKit = new DrumKitInstrument({ context: context as unknown as AudioContext })

    drumKit.triggerNote(38, 2, 0.1, 90)
    drumKit.triggerNote(42, 2.5, 0.1, 80)

    expect(context.bufferSources).toHaveLength(2)
    expect(context.filters.some((filter) => filter.type === 'bandpass')).toBe(true)
    expect(context.filters.some((filter) => filter.type === 'highpass')).toBe(true)
    expect(context.bufferSources[0].start).toHaveBeenCalledWith(2)
    expect(context.bufferSources[1].start).toHaveBeenCalledWith(2.5)
  })

  it('auditions drum sounds with automatic cleanup', () => {
    const context = new FakeAudioContext()
    const drumKit = new DrumKitInstrument({ context: context as unknown as AudioContext })

    context.currentTime = 3
    drumKit.auditionNote(39, 100, 0.2)
    expect(drumKit.getActiveVoiceCount()).toBe(1)

    context.bufferSources[0].onended?.()

    expect(drumKit.getActiveVoiceCount()).toBe(0)
    expect(context.bufferSources[0].disconnect).toHaveBeenCalled()
  })
})
