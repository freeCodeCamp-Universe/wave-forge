import { describe, expect, it, vi } from 'vitest'
import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
  SimpleSynth,
} from './SimpleSynth'

class FakeAudioParam {
  value = 0
  cancelScheduledValues = vi.fn()
  setValueAtTime = vi.fn((value: number, _time: number) => {
    this.value = value
  })
  linearRampToValueAtTime = vi.fn((value: number, _time: number) => {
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

  it('normalizes MIDI velocity values for playback gain', () => {
    expect(normalizeVelocityRatio(1)).toBeCloseTo(1 / 127)
    expect(normalizeVelocityRatio(127)).toBe(1)
    expect(normalizeVelocity(1)).toBeGreaterThanOrEqual(0.02)
    expect(normalizeVelocity(127)).toBeLessThanOrEqual(0.9)
    expect(normalizeVelocity(undefined)).toBeCloseTo(normalizeVelocity(100))
  })

  it('uses a nonlinear velocity curve for clearer dynamics', () => {
    const lowGain = normalizeVelocity(24)
    const midGain = normalizeVelocity(64)
    const highGain = normalizeVelocity(120)

    expect(lowGain).toBeLessThan(midGain)
    expect(midGain).toBeLessThan(highGain)
    expect(midGain).toBeLessThan(64 / 127)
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
    const gain = context.gains[1]

    expect(oscillator.type).toBe('triangle')
    expect(oscillator.frequency.setValueAtTime).toHaveBeenCalledWith(440, 1)
    expect(gain.gain.setValueAtTime).toHaveBeenCalledWith(0, 1)
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(normalizeVelocity(0.7), 1.0208)
    expect(oscillator.connect).toHaveBeenCalledWith(gain)
    expect(gain.connect).toHaveBeenCalledWith(context.gains[0])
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
    const gain = context.gains[1]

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
    const gain = context.gains[1]

    expect(oscillator.frequency.setValueAtTime).toHaveBeenCalledWith(midiPitchToFrequency(72), 3)
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(normalizeVelocity(0.6), 3.0112)
    expect(oscillator.stop).toHaveBeenCalledWith(3.58)
  })

  it('uses MIDI velocity values to change gain', () => {
    const context = new FakeAudioContext()
    const synth = new SimpleSynth({
      context: context as unknown as AudioContext,
      attackSeconds: 0.01,
    })

    synth.triggerNote(72, 3, 0.5, 64)

    const gain = context.gains[1]

    const attackRamp = gain.gain.linearRampToValueAtTime.mock.calls[0]
    expect(attackRamp[0]).toBeCloseTo(normalizeVelocity(64))
    expect(attackRamp[1]).toBeCloseTo(3.011968503937008)
  })

  it('applies softer attacks to low velocity and sharper attacks to high velocity', () => {
    const lowContext = new FakeAudioContext()
    const lowSynth = new SimpleSynth({
      context: lowContext as unknown as AudioContext,
      attackSeconds: 0.01,
    })
    lowSynth.noteOn(60, 1, 24)

    const highContext = new FakeAudioContext()
    const highSynth = new SimpleSynth({
      context: highContext as unknown as AudioContext,
      attackSeconds: 0.01,
    })
    highSynth.noteOn(60, 1, 120)

    const lowRampTime = lowContext.gains[1].gain.linearRampToValueAtTime.mock.calls[0][1]
    const highRampTime = highContext.gains[1].gain.linearRampToValueAtTime.mock.calls[0][1]

    expect(lowRampTime).toBeGreaterThan(highRampTime)
  })

  it('cleans up a voice when the oscillator ends', () => {
    const context = new FakeAudioContext()
    const synth = new SimpleSynth({ context: context as unknown as AudioContext })

    synth.noteOn(69, 1, 0.8)
    context.oscillators[0].onended?.()

    expect(synth.getActiveVoiceCount()).toBe(0)
    expect(context.oscillators[0].disconnect).toHaveBeenCalled()
    expect(context.gains[1].disconnect).toHaveBeenCalled()
  })

  it('throws when used after dispose', () => {
    const context = new FakeAudioContext()
    const synth = new SimpleSynth({ context: context as unknown as AudioContext })

    synth.dispose()

    expect(() => synth.noteOn(69)).toThrow('SimpleSynth has been disposed')
  })
})
