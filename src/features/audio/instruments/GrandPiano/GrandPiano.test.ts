import { describe, expect, it, vi } from 'vitest'
import { midiPitchToFrequency, normalizeVelocity } from '../../synth/SimpleSynth'
import { GrandPianoInstrument, grandPianoDefinition } from '.'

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

describe('GrandPianoInstrument', () => {
  it('exposes lightweight synthesized grand piano presets', () => {
    expect(grandPianoDefinition.metadata.presets.map((preset) => preset.name)).toEqual([
      'Concert Grand',
      'Bright Grand',
    ])
    expect(grandPianoDefinition.metadata.description).toContain('hammer attack')
    expect(grandPianoDefinition.metadata.description).toContain('resonance')
  })

  it('creates multiple detuned strings plus hammer and resonance layers', () => {
    const context = new FakeAudioContext()
    const output = context.createGain()
    const piano = new GrandPianoInstrument({
      context: context as unknown as AudioContext,
      output: output as unknown as GainNode,
      presetId: 'concert-grand',
    })

    piano.noteOn(69, 1, 100)

    const [lowString, centerString, highString, resonance, hammer] = context.oscillators
    const [, lowGain, centerGain, highGain, resonanceGain, hammerGain] = context.gains
    const frequency = midiPitchToFrequency(69)

    expect(context.oscillators).toHaveLength(5)
    expect(lowString.type).toBe('sine')
    expect(centerString.type).toBe('triangle')
    expect(highString.type).toBe('sine')
    expect(resonance.type).toBe('sine')
    expect(hammer.type).toBe('triangle')
    expect(lowString.frequency.setValueAtTime).toHaveBeenCalledWith(expect.closeTo(439.187, 3), 1)
    expect(centerString.frequency.setValueAtTime).toHaveBeenCalledWith(frequency, 1)
    expect(highString.frequency.setValueAtTime).toHaveBeenCalledWith(expect.closeTo(440.814, 3), 1)
    expect(resonance.frequency.setValueAtTime).toHaveBeenCalledWith(frequency * 2, 1)
    expect(hammer.frequency.setValueAtTime).toHaveBeenCalledWith(frequency * 4, 1)
    expect(lowGain.connect).toHaveBeenCalledWith(output)
    expect(centerGain.connect).toHaveBeenCalledWith(output)
    expect(highGain.connect).toHaveBeenCalledWith(output)
    expect(resonanceGain.connect).toHaveBeenCalledWith(output)
    expect(hammerGain.connect).toHaveBeenCalledWith(output)
  })

  it('uses hammer attack, string decay, resonance decay, and velocity response', () => {
    const context = new FakeAudioContext()
    const piano = new GrandPianoInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'concert-grand',
    })

    piano.triggerNote(72, 2, 0.5, 90)

    const [, lowGain, centerGain, , resonanceGain, hammerGain] = context.gains
    const velocityGain = normalizeVelocity(90)

    expect(centerGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(velocityGain * 0.68, 2.004)
    expect(centerGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      velocityGain * 0.68 * 0.22,
      2.904
    )
    expect(lowGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      velocityGain * 0.68 * 0.54,
      2.004
    )
    expect(resonanceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 3.25)
    expect(hammerGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.045)
    expect(centerGain.gain.cancelScheduledValues).toHaveBeenCalledWith(2.5)
    expect(centerGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.7800000000000002)
  })

  it('makes Bright Grand more percussive and resonant', () => {
    const context = new FakeAudioContext()
    const piano = new GrandPianoInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'bright-grand',
    })

    piano.noteOn(69, 0, 127)

    const resonance = context.oscillators[3]
    const hammerGain = context.gains[5]
    const frequency = midiPitchToFrequency(69)

    expect(resonance.frequency.setValueAtTime).toHaveBeenCalledWith(frequency * 3, 0)
    expect(hammerGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      normalizeVelocity(127) * 0.12 * 1.55,
      0.006
    )
  })
})
