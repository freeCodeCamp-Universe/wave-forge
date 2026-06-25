import { describe, expect, it, vi } from 'vitest'
import { midiPitchToFrequency } from '../../synth/SimpleSynth'
import { OrganInstrument, organDefinition } from '.'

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

describe('OrganInstrument', () => {
  it('exposes Hammond-inspired metadata without velocity sensitivity', () => {
    expect(organDefinition.metadata.supportsVelocity).toBe(false)
    expect(organDefinition.metadata.presets.map((preset) => preset.name)).toEqual([
      'Classic Drawbar',
      'Full Drawbar',
    ])
    expect(organDefinition.metadata.description).toContain('Hammond-inspired')
    expect(organDefinition.metadata.description).toContain('Rotary speaker')
  })

  it('creates a drawbar-style harmonic oscillator mix', () => {
    const context = new FakeAudioContext()
    const output = context.createGain()
    const organ = new OrganInstrument({
      context: context as unknown as AudioContext,
      output: output as unknown as GainNode,
      presetId: 'classic-drawbar',
    })

    organ.noteOn(60, 1, 10)

    const frequency = midiPitchToFrequency(60)

    expect(context.oscillators).toHaveLength(8)
    expect(context.oscillators.map((oscillator) => oscillator.type)).toEqual([
      'sine',
      'sine',
      'sine',
      'sine',
      'sine',
      'sine',
      'sine',
      'sine',
    ])
    expect(context.oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(frequency * 0.5, 1)
    expect(context.oscillators[1].frequency.setValueAtTime).toHaveBeenCalledWith(frequency, 1)
    expect(context.oscillators[4].frequency.setValueAtTime).toHaveBeenCalledWith(frequency * 3, 1)
    expect(context.gains[1].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.42, 1.004)
    expect(context.gains[2].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.82, 1.004)
    expect(context.gains[1].connect).toHaveBeenCalledWith(output)
  })

  it('ignores velocity and disables slow attack', () => {
    const quietContext = new FakeAudioContext()
    const quiet = new OrganInstrument({
      context: quietContext as unknown as AudioContext,
      output: quietContext.createGain() as unknown as GainNode,
      presetId: 'classic-drawbar',
    })
    const loudContext = new FakeAudioContext()
    const loud = new OrganInstrument({
      context: loudContext as unknown as AudioContext,
      output: loudContext.createGain() as unknown as GainNode,
      presetId: 'classic-drawbar',
    })

    quiet.noteOn(60, 1, 1)
    loud.noteOn(60, 1, 127)

    expect(quietContext.gains[2].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.82, 1.004)
    expect(loudContext.gains[2].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.82, 1.004)
  })

  it('makes Full Drawbar louder in upper harmonics', () => {
    const context = new FakeAudioContext()
    const organ = new OrganInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'full-drawbar',
    })

    organ.triggerNote(60, 2, 0.5, 1)

    expect(context.gains[3].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.32, 2.004)
    expect(context.gains[5].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.26, 2.004)
    expect(context.gains[1].gain.cancelScheduledValues).toHaveBeenCalledWith(2.5)
    expect(context.gains[1].gain.setValueAtTime).toHaveBeenCalledWith(0.5, 2.5)
    expect(context.gains[1].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.6)
    expect(context.oscillators[0].stop).toHaveBeenCalledWith(2.62)
  })
})
