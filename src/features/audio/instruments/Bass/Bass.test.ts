import { describe, expect, it, vi } from 'vitest'
import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
} from '../../synth/SimpleSynth'
import { BassInstrument, bassDefinition } from '.'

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

describe('BassInstrument', () => {
  it('exposes finger, picked, and synth bass presets', () => {
    expect(bassDefinition.metadata.presets.map((preset) => preset.name)).toEqual([
      'Finger Bass',
      'Picked Bass',
      'Synth Bass',
    ])
    expect(bassDefinition.metadata.description).toContain('fast attack')
    expect(bassDefinition.metadata.description).toContain('low harmonics')
  })

  it('creates sub, body, low harmonic, and attack layers', () => {
    const context = new FakeAudioContext()
    const output = context.createGain()
    const bass = new BassInstrument({
      context: context as unknown as AudioContext,
      output: output as unknown as GainNode,
      presetId: 'finger-bass',
    })

    bass.noteOn(40, 1, 100)

    const [sub, body, harmonic, attack] = context.oscillators
    const [, subGain, bodyGain, harmonicGain, attackGain] = context.gains
    const frequency = midiPitchToFrequency(40)

    expect(context.oscillators).toHaveLength(4)
    expect(sub.type).toBe('sine')
    expect(body.type).toBe('triangle')
    expect(harmonic.type).toBe('triangle')
    expect(attack.type).toBe('triangle')
    expect(sub.frequency.setValueAtTime).toHaveBeenCalledWith(frequency / 2, 1)
    expect(body.frequency.setValueAtTime).toHaveBeenCalledWith(frequency, 1)
    expect(harmonic.frequency.setValueAtTime).toHaveBeenCalledWith(frequency * 2, 1)
    expect(attack.frequency.setValueAtTime).toHaveBeenCalledWith(frequency * 3, 1)
    expect(subGain.connect).toHaveBeenCalledWith(output)
    expect(bodyGain.connect).toHaveBeenCalledWith(output)
    expect(harmonicGain.connect).toHaveBeenCalledWith(output)
    expect(attackGain.connect).toHaveBeenCalledWith(output)
  })

  it('uses fast attack, low sustain harmonics, and velocity response', () => {
    const context = new FakeAudioContext()
    const bass = new BassInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'finger-bass',
    })

    bass.triggerNote(40, 2, 0.5, 90)

    const [, subGain, bodyGain, harmonicGain, attackGain] = context.gains
    const velocityGain = normalizeVelocity(90)
    const velocityRatio = normalizeVelocityRatio(90)

    expect(subGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(velocityGain * 0.78, 2.008)
    expect(subGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      velocityGain * 0.78 * 0.72,
      2.188
    )
    expect(bodyGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(velocityGain * 0.38, 2.008)
    expect(harmonicGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.12 * (0.65 + velocityRatio * 0.55) * 0.72 * 0.7, 5),
      2.188
    )
    expect(attackGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.055)
    expect(subGain.gain.cancelScheduledValues).toHaveBeenCalledWith(2.5)
    expect(subGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.62)
  })

  it('makes picked bass brighter and synth bass use a saw body', () => {
    const pickedContext = new FakeAudioContext()
    const picked = new BassInstrument({
      context: pickedContext as unknown as AudioContext,
      output: pickedContext.createGain() as unknown as GainNode,
      presetId: 'picked-bass',
    })
    picked.noteOn(40, 0, 127)

    const synthContext = new FakeAudioContext()
    const synth = new BassInstrument({
      context: synthContext as unknown as AudioContext,
      output: synthContext.createGain() as unknown as GainNode,
      presetId: 'synth-bass',
    })
    synth.noteOn(40, 0, 127)

    expect(pickedContext.oscillators[3].frequency.setValueAtTime).toHaveBeenCalledWith(
      midiPitchToFrequency(40) * 4,
      0
    )
    expect(synthContext.oscillators[1].type).toBe('sawtooth')
    expect(synthContext.oscillators[3].frequency.setValueAtTime).toHaveBeenCalledWith(
      midiPitchToFrequency(40) * 2,
      0
    )
  })
})
