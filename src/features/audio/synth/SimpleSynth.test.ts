import { describe, expect, it, vi } from 'vitest'
import { midiPitchToFrequency, SimpleSynth } from './SimpleSynth'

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

class FakeOscillatorNode extends FakeAudioNode {
  type: OscillatorType = 'sine'
  frequency = new FakeAudioParam()
  start = vi.fn()
  stop = vi.fn()
  onended: (() => void) | null = null
}

class FakeAudioContext {
  currentTime = 0
  destination = new FakeAudioNode()
  oscillators: FakeOscillatorNode[] = []
  gains: FakeGainNode[] = []

  createOscillator(): OscillatorNode {
    const oscillator = new FakeOscillatorNode()
    this.oscillators.push(oscillator)
    return oscillator as unknown as OscillatorNode
  }

  createGain(): GainNode {
    const gain = new FakeGainNode()
    this.gains.push(gain)
    return gain as unknown as GainNode
  }
}

describe('SimpleSynth', () => {
  it('converts MIDI pitch to frequency', () => {
    expect(midiPitchToFrequency(69)).toBe(440)
    expect(midiPitchToFrequency(81)).toBe(880)
    expect(midiPitchToFrequency(57)).toBe(220)
  })

  it('starts a note with oscillator and gain envelope', () => {
    const context = new FakeAudioContext()
    const synth = new SimpleSynth({
      context: context as unknown as AudioContext,
      waveform: 'triangle',
      attackSeconds: 0.02,
    })

    synth.noteOn(69, 1, 0.7)

    const oscillator = context.oscillators[0]
    const gain = context.gains[0]

    expect(oscillator.type).toBe('triangle')
    expect(oscillator.frequency.setValueAtTime).toHaveBeenCalledWith(440, 1)
    expect(gain.gain.setValueAtTime).toHaveBeenCalledWith(0, 1)
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.7, 1.02)
    expect(oscillator.connect).toHaveBeenCalledWith(gain)
    expect(gain.connect).toHaveBeenCalledWith(context.destination)
    expect(oscillator.start).toHaveBeenCalledWith(1)
    expect(synth.getActiveVoiceCount()).toBe(1)
  })

  it('releases a note with a short envelope before stopping', () => {
    const context = new FakeAudioContext()
    const synth = new SimpleSynth({
      context: context as unknown as AudioContext,
      releaseSeconds: 0.1,
    })

    synth.noteOn(69, 1, 0.8)
    synth.noteOff(69, 2)

    const oscillator = context.oscillators[0]
    const gain = context.gains[0]

    expect(gain.gain.cancelScheduledValues).toHaveBeenCalledWith(2)
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.1)
    expect(oscillator.stop).toHaveBeenCalledWith(2.1)
  })

  it('triggers a note with noteOn and noteOff timing', () => {
    const context = new FakeAudioContext()
    const synth = new SimpleSynth({
      context: context as unknown as AudioContext,
      attackSeconds: 0.01,
      releaseSeconds: 0.08,
    })

    synth.triggerNote(72, 3, 0.5, 0.6)

    const oscillator = context.oscillators[0]
    const gain = context.gains[0]

    expect(oscillator.frequency.setValueAtTime).toHaveBeenCalledWith(midiPitchToFrequency(72), 3)
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.6, 3.01)
    expect(oscillator.stop).toHaveBeenCalledWith(3.58)
  })

  it('cleans up a voice when the oscillator ends', () => {
    const context = new FakeAudioContext()
    const synth = new SimpleSynth({ context: context as unknown as AudioContext })

    synth.noteOn(69, 1, 0.8)
    context.oscillators[0].onended?.()

    expect(synth.getActiveVoiceCount()).toBe(0)
    expect(context.oscillators[0].disconnect).toHaveBeenCalled()
    expect(context.gains[0].disconnect).toHaveBeenCalled()
  })

  it('throws when used after dispose', () => {
    const context = new FakeAudioContext()
    const synth = new SimpleSynth({ context: context as unknown as AudioContext })

    synth.dispose()

    expect(() => synth.noteOn(69)).toThrow('SimpleSynth has been disposed')
  })
})
