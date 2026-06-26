import { describe, expect, it, vi } from 'vitest'
import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
} from '../../synth/SimpleSynth'
import { PadInstrument, padDefinition } from '.'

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

class FakeStereoPannerNode extends FakeAudioNode {
  pan = new FakeAudioParam()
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
  panners: FakeStereoPannerNode[] = []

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

  createStereoPanner(): StereoPannerNode {
    const panner = new FakeStereoPannerNode()
    this.panners.push(panner)
    return panner as unknown as StereoPannerNode
  }
}

describe('PadInstrument', () => {
  it('exposes ambient pad metadata', () => {
    expect(padDefinition.metadata.presets.map((preset) => preset.name)).toEqual([
      'Ambient Pad',
      'Wide Pad',
    ])
    expect(padDefinition.metadata.description).toContain('long attack')
    expect(padDefinition.metadata.description).toContain('long release')
    expect(padDefinition.metadata.description).toContain('layered oscillators')
    expect(padDefinition.metadata.description).toContain('chorus')
    expect(padDefinition.metadata.description).toContain('wide stereo')
    expect(padDefinition.metadata.adsr).toEqual({
      attackSeconds: 0.7,
      decaySeconds: 0.75,
      sustainLevel: 0.86,
      releaseSeconds: 2.4,
    })
  })

  it('creates layered oscillators with chorus modulation and wide stereo panning', () => {
    const context = new FakeAudioContext()
    const output = context.createGain()
    const pad = new PadInstrument({
      context: context as unknown as AudioContext,
      output: output as unknown as GainNode,
      presetId: 'ambient-pad',
    })

    pad.noteOn(60, 1, 100)

    const frequency = midiPitchToFrequency(60)
    const voiceOscillators = context.oscillators.slice(0, 5)
    const chorusOscillators = context.oscillators.slice(5)
    const chorusDepths = context.gains.slice(1, 6)
    const voiceGains = context.gains.slice(6)

    expect(context.oscillators).toHaveLength(10)
    expect(voiceOscillators.map((oscillator) => oscillator.type)).toEqual([
      'triangle',
      'triangle',
      'triangle',
      'triangle',
      'triangle',
    ])
    expect(voiceOscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(frequency * 2 ** (-14 / 1200), 5),
      1
    )
    expect(voiceOscillators[2].frequency.setValueAtTime).toHaveBeenCalledWith(frequency, 1)
    expect(voiceOscillators[4].frequency.setValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(frequency * 2 ** (14 / 1200), 5),
      1
    )
    expect(chorusOscillators.map((oscillator) => oscillator.type)).toEqual([
      'sine',
      'sine',
      'sine',
      'sine',
      'sine',
    ])
    expect(chorusOscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(0.08, 1)
    expect(chorusDepths[0].gain.setValueAtTime).toHaveBeenCalledWith((frequency * 7) / 1200, 1)
    expect(context.panners.map((panner) => panner.pan.value)).toEqual([-0.78, -0.36, 0, 0.36, 0.78])
    expect(chorusOscillators[0].connect).toHaveBeenCalledWith(chorusDepths[0])
    expect(chorusDepths[0].connect).toHaveBeenCalledWith(voiceOscillators[0].frequency)
    expect(voiceGains[0].connect).toHaveBeenCalledWith(context.panners[0])
    expect(context.panners[0].connect).toHaveBeenCalledWith(output)
  })

  it('uses long attack, long release, and velocity response', () => {
    const context = new FakeAudioContext()
    const pad = new PadInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'ambient-pad',
    })

    pad.triggerNote(60, 2, 1, 90)

    const [, , , , , , firstVoiceGain] = context.gains
    const velocityGain = normalizeVelocity(90)
    const velocityRatio = normalizeVelocityRatio(90)

    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.2 * (0.82 + velocityRatio * 0.16) * 0.24, 5),
      2.05
    )
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.2 * (0.82 + velocityRatio * 0.16), 5),
      2.7
    )
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.2 * 0.86, 5),
      3.45
    )
    expect(firstVoiceGain.gain.cancelScheduledValues).toHaveBeenCalledWith(3)
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 5.4)
  })

  it('makes Wide Pad slower, wider, and saw-based', () => {
    const context = new FakeAudioContext()
    const pad = new PadInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'wide-pad',
    })

    pad.triggerNote(60, 1, 1, 127)

    const voiceOscillators = context.oscillators.slice(0, 5)
    const [, , , , , , firstVoiceGain] = context.gains
    const velocityGain = normalizeVelocity(127)
    const velocityRatio = normalizeVelocityRatio(127)

    expect(voiceOscillators.map((oscillator) => oscillator.type)).toEqual([
      'sawtooth',
      'sawtooth',
      'sawtooth',
      'sawtooth',
      'sawtooth',
    ])
    expect(context.panners.map((panner) => panner.pan.value)).toEqual([-0.88, -0.48, 0, 0.48, 0.88])
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.16 * (0.82 + velocityRatio * 0.16) * 0.2, 5),
      1.05
    )
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.16 * (0.82 + velocityRatio * 0.16), 5),
      1.9
    )
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.16 * 0.88, 5),
      2.8
    )
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 5)
  })
})
