import { describe, expect, it, vi } from 'vitest'
import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
} from '../../synth/SimpleSynth'
import { StringsInstrument, stringsDefinition } from '.'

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

describe('StringsInstrument', () => {
  it('exposes ensemble pad metadata', () => {
    expect(stringsDefinition.metadata.presets.map((preset) => preset.name)).toEqual([
      'Ensemble Pad',
      'Warm Section',
    ])
    expect(stringsDefinition.metadata.description).toContain('slow attack')
    expect(stringsDefinition.metadata.description).toContain('medium release')
    expect(stringsDefinition.metadata.description).toContain('detuned oscillators')
    expect(stringsDefinition.metadata.description).toContain('chorus')
  })

  it('creates multiple detuned oscillators with chorus modulation', () => {
    const context = new FakeAudioContext()
    const output = context.createGain()
    const strings = new StringsInstrument({
      context: context as unknown as AudioContext,
      output: output as unknown as GainNode,
      presetId: 'ensemble-pad',
    })

    strings.noteOn(60, 1, 100)

    const frequency = midiPitchToFrequency(60)
    const voiceOscillators = context.oscillators.slice(0, 5)
    const chorusOscillators = context.oscillators.slice(5)
    const chorusDepths = context.gains.slice(1, 6)
    const voiceGains = context.gains.slice(6)

    expect(context.oscillators).toHaveLength(10)
    expect(voiceOscillators.map((oscillator) => oscillator.type)).toEqual([
      'sawtooth',
      'triangle',
      'sawtooth',
      'triangle',
      'sawtooth',
    ])
    expect(voiceOscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(frequency * 2 ** (-9 / 1200), 5),
      1
    )
    expect(voiceOscillators[2].frequency.setValueAtTime).toHaveBeenCalledWith(frequency, 1)
    expect(voiceOscillators[4].frequency.setValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(frequency * 2 ** (10 / 1200), 5),
      1
    )
    expect(chorusOscillators.map((oscillator) => oscillator.type)).toEqual([
      'sine',
      'sine',
      'sine',
      'sine',
      'sine',
    ])
    expect(chorusOscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(0.18, 1)
    expect(chorusDepths[0].gain.setValueAtTime).toHaveBeenCalledWith((frequency * 5) / 1200, 1)
    expect(chorusOscillators[0].connect).toHaveBeenCalledWith(chorusDepths[0])
    expect(chorusDepths[0].connect).toHaveBeenCalledWith(voiceOscillators[0].frequency)
    expect(voiceGains[0].connect).toHaveBeenCalledWith(output)
  })

  it('uses slow attack, medium release, and velocity response', () => {
    const context = new FakeAudioContext()
    const strings = new StringsInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'ensemble-pad',
    })

    strings.triggerNote(60, 2, 0.5, 90)

    const [, , , , , , firstVoiceGain] = context.gains
    const velocityGain = normalizeVelocity(90)
    const velocityRatio = normalizeVelocityRatio(90)

    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.24 * (0.85 + velocityRatio * 0.2), 5),
      2.32
    )
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.24 * 0.82, 5),
      2.67
    )
    expect(firstVoiceGain.gain.cancelScheduledValues).toHaveBeenCalledWith(2.5)
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 3.15)
  })

  it('makes Warm Section slower and more sustained', () => {
    const context = new FakeAudioContext()
    const strings = new StringsInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'warm-section',
    })

    strings.triggerNote(60, 1, 0.5, 127)

    const [, , , , , , firstVoiceGain] = context.gains
    const velocityGain = normalizeVelocity(127)
    const velocityRatio = normalizeVelocityRatio(127)

    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.22 * (0.85 + velocityRatio * 0.2), 5),
      1.42
    )
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.22 * 0.88, 5),
      1.7
    )
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.3)
  })
})
