import { describe, expect, it, vi } from 'vitest'
import { midiPitchToFrequency, normalizeVelocity } from '../../synth/SimpleSynth'
import { ElectricPianoInstrument, electricPianoDefinition } from '.'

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

describe('ElectricPianoInstrument', () => {
  it('exposes Rhodes/Wurlitzer-style presets', () => {
    expect(electricPianoDefinition.metadata.presets.map((preset) => preset.name)).toEqual([
      'Soft EP',
      'Bright EP',
    ])
    expect(electricPianoDefinition.metadata.description).toContain('Rhodes/Wurlitzer')
  })

  it('creates a warm body, FM tine, and bell overtone for notes', () => {
    const context = new FakeAudioContext()
    const output = context.createGain()
    const electricPiano = new ElectricPianoInstrument({
      context: context as unknown as AudioContext,
      output: output as unknown as GainNode,
      presetId: 'soft-ep',
    })

    electricPiano.noteOn(69, 1, 100)

    const [body, tine, bell, modulator] = context.oscillators
    const [outputGain, modulationDepth, bodyGain, tineGain, bellGain] = context.gains
    const frequency = midiPitchToFrequency(69)

    expect(outputGain).toBe(output)
    expect(body.type).toBe('sine')
    expect(tine.type).toBe('triangle')
    expect(bell.type).toBe('sine')
    expect(modulator.type).toBe('sine')
    expect(body.frequency.setValueAtTime).toHaveBeenCalledWith(frequency, 1)
    expect(tine.frequency.setValueAtTime).toHaveBeenCalledWith(frequency, 1)
    expect(bell.frequency.setValueAtTime).toHaveBeenCalledWith(frequency * 2.01, 1)
    expect(modulator.frequency.setValueAtTime).toHaveBeenCalledWith(frequency * 2, 1)
    expect(modulationDepth.connect).toHaveBeenCalledWith(tine.frequency)
    expect(bodyGain.connect).toHaveBeenCalledWith(output)
    expect(tineGain.connect).toHaveBeenCalledWith(output)
    expect(bellGain.connect).toHaveBeenCalledWith(output)
  })

  it('uses soft attack, warm sustain, and short bell decay', () => {
    const context = new FakeAudioContext()
    const electricPiano = new ElectricPianoInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'soft-ep',
    })

    electricPiano.triggerNote(72, 2, 0.5, 90)

    const [, , bodyGain, tineGain, bellGain] = context.gains
    const velocityGain = normalizeVelocity(90)

    expect(bodyGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(velocityGain * 0.72, 2.018)
    expect(bodyGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      velocityGain * 0.72 * 0.58,
      2.4379999999999997
    )
    expect(tineGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(velocityGain * 0.22, 2.018)
    expect(bellGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.2800000000000002)
    expect(bodyGain.gain.cancelScheduledValues).toHaveBeenCalledWith(2.5)
    expect(bodyGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.92)
  })

  it('makes Bright EP more bell-forward than Soft EP', () => {
    const context = new FakeAudioContext()
    const electricPiano = new ElectricPianoInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'bright-ep',
    })

    electricPiano.noteOn(69, 0, 127)

    const bell = context.oscillators[2]
    const frequency = midiPitchToFrequency(69)

    expect(bell.frequency.setValueAtTime).toHaveBeenCalledWith(frequency * 3.01, 0)
  })
})
