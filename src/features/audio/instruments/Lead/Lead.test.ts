import { describe, expect, it, vi } from 'vitest'
import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
} from '../../synth/SimpleSynth'
import { LeadInstrument, leadDefinition } from '.'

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

describe('LeadInstrument', () => {
  it('exposes classic, square, and saw mono lead presets', () => {
    expect(leadDefinition.metadata.presets.map((preset) => preset.name)).toEqual([
      'Classic Lead',
      'Square Lead',
      'Saw Lead',
    ])
    expect(leadDefinition.metadata.description).toContain('mono lead')
    expect(leadDefinition.metadata.description).toContain('Legato support')
    expect(leadDefinition.metadata.supportsVelocity).toBe(true)
  })

  it('creates a focused Classic Lead voice with an octave companion', () => {
    const context = new FakeAudioContext()
    const output = context.createGain()
    const lead = new LeadInstrument({
      context: context as unknown as AudioContext,
      output: output as unknown as GainNode,
      presetId: 'classic-lead',
    })

    lead.noteOn(69, 1, 100)

    const frequency = midiPitchToFrequency(69)

    expect(context.oscillators).toHaveLength(2)
    expect(context.oscillators[0].type).toBe('sawtooth')
    expect(context.oscillators[1].type).toBe('square')
    expect(context.oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(frequency, 1)
    expect(context.oscillators[1].frequency.setValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(frequency * 2 * 2 ** (5 / 1200), 5),
      1
    )
    expect(context.gains[1].connect).toHaveBeenCalledWith(output)
    expect(context.gains[2].connect).toHaveBeenCalledWith(output)
  })

  it('uses preset waveforms and lead envelopes', () => {
    const squareContext = new FakeAudioContext()
    const squareLead = new LeadInstrument({
      context: squareContext as unknown as AudioContext,
      output: squareContext.createGain() as unknown as GainNode,
      presetId: 'square-lead',
    })
    const sawContext = new FakeAudioContext()
    const sawLead = new LeadInstrument({
      context: sawContext as unknown as AudioContext,
      output: sawContext.createGain() as unknown as GainNode,
      presetId: 'saw-lead',
    })

    squareLead.triggerNote(60, 2, 0.5, 90)
    sawLead.triggerNote(60, 3, 0.5, 90)

    const [, squareMainGain] = squareContext.gains
    const velocityGain = normalizeVelocity(90)
    const velocityRatio = normalizeVelocityRatio(90)

    expect(squareContext.oscillators.map((oscillator) => oscillator.type)).toEqual([
      'square',
      'square',
    ])
    expect(sawContext.oscillators.map((oscillator) => oscillator.type)).toEqual([
      'sawtooth',
      'sawtooth',
    ])
    expect(squareMainGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.82 * (0.88 + velocityRatio * 0.18), 5),
      2.004
    )
    expect(squareMainGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.82 * 0.7, 5),
      2.054
    )
    expect(squareMainGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.59)
  })

  it('runs in mono mode by releasing an overlapping voice before the next note', () => {
    const context = new FakeAudioContext()
    const lead = new LeadInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'classic-lead',
    })

    lead.triggerNote(60, 1, 1, 100)
    lead.triggerNote(64, 1.25, 0.5, 100)

    const [, firstMainGain, firstCompanionGain] = context.gains

    expect(firstMainGain.gain.cancelScheduledValues).toHaveBeenCalledWith(1.25)
    expect(firstMainGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 1.275)
    expect(firstCompanionGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 1.275)
    expect(context.oscillators[0].stop).toHaveBeenCalledWith(1.295)
  })
})
